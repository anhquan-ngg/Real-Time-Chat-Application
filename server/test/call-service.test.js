import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import mongoose from 'mongoose';
import User from '../models/UserModel.js';
import Channel from '../models/ChannelModel.js';
import { CallClaim, CallSession } from '../models/CallSessionModel.js';
import { createCallService } from '../services/call-service.js';

const uri = process.env.CALL_TEST_MONGO;
const device = () => randomUUID();
const code = (expected) => ({ code: expected });

test('call lifecycle, permissions, concurrency and recovery against a local replica set', { skip: !uri }, async (t) => {
    const url = new URL(uri);
    assert.ok(url.protocol === 'mongodb:' && ['localhost', '127.0.0.1'].includes(url.hostname), 'Use an isolated single-node local replica set');
    await mongoose.connect(uri, { dbName: `call_test_${randomUUID().replaceAll('-', '')}`, serverSelectionTimeoutMS: 5000 });
    t.after(() => mongoose.disconnect());
    await Promise.all([CallSession.createIndexes(), CallClaim.createIndexes()]);
    const users = Array.from({ length: 11 }, (_, i) => ({ email: `calls-${i}@example.test`, password: 'fixture-only', firstName: `User ${i}`, profileSetup: true }));
    const ids = (await User.insertMany(users)).map((user) => user.id);
    const channel = await Channel.create({ name: 'Test channel', admin: ids[0], members: ids.slice(1, 10) });
    const rooms = new Map(), notices = [];
    let failCreate = false, failToken = false;
    const media = {
        url: 'wss://media.example.test',
        async createRoom({ name, maxParticipants }) {
            if (failCreate) throw new Error('Simulated room failure');
            rooms.set(name, { maxParticipants, identities: new Set() });
        },
        async issueToken(options) {
            assert.deepEqual(Object.keys(options).sort(), ['identity', 'roomName']);
            if (failToken) throw new Error('Simulated token failure');
            return options.identity;
        },
        async deleteRoom(name) { rooms.delete(name); },
        async listParticipants(name) { return Array.from(rooms.get(name)?.identities ?? [], (identity) => ({ identity })); },
        async removeParticipant(name, identity) { rooms.get(name)?.identities.delete(identity); },
    };
    const options = { media, isUserOnline: (id) => id !== ids[10], notifyUsers: (ids, value) => notices.push({ ids, value }) };
    const calls = createCallService(options);
    const start = (index, kind, targetId, deviceId = device(), requestId = device()) => calls.start(ids[index], { kind, targetId, deviceId, requestId });
    await assert.rejects(start(0, 'dm', ids[10]), code('USER_OFFLINE'));
    await assert.rejects(start(10, 'channel', channel.id), code('NOT_FOUND'));
    await assert.rejects(createCallService({ ...options, allowNew: false }).start(ids[0], { kind: 'dm', targetId: ids[1], deviceId: device(), requestId: device() }), code('CALLS_PAUSED'));
    failCreate = true;
    await assert.rejects(start(0, 'dm', ids[1]), code('MEDIA_UNAVAILABLE'));
    assert.equal(await CallClaim.countDocuments(), 0);
    failCreate = false;

    const source = device(), requestId = device();
    const parallel = await Promise.allSettled([start(0, 'dm', ids[1], source, requestId), start(1, 'dm', ids[0])]);
    assert.equal(parallel.filter((item) => item.status === 'fulfilled').length, 1);
    const winner = parallel.find((item) => item.status === 'fulfilled').value.call;
    const caller = winner.callerId, peer = winner.peerId;
    const callerDevice = winner.participants.find((p) => p.userId === caller).deviceId;
    assert.equal((await calls.current(peer)).call.state, 'ringing');
    assert.equal((await calls.current(ids[2])).call, null);
    await assert.rejects(calls.action(ids[2], winner._id, 'accept', device()), code('NOT_FOUND'));
    const d1 = device(), d2 = device();
    const race = await Promise.allSettled([calls.action(peer, winner._id, 'accept', d1), calls.action(peer, winner._id, 'accept', d2)]);
    assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(race.find((x) => x.status === 'rejected').reason.code, 'DEVICE_IN_USE');
    assert.equal((await calls.action(caller, winner._id, 'join', callerDevice)).call.state, 'active');
    assert.equal((await calls.action(caller, winner._id, 'end', callerDevice)).call.state, 'ended');
    assert.equal(await CallClaim.countDocuments(), 0);

    const skipped = await start(0, 'dm', ids[1]);
    await CallSession.updateOne({ _id: skipped.call._id }, { $set: { ringUntil: new Date(0) } });
    await calls.sweep();
    assert.equal((await CallSession.findById(skipped.call._id)).reason, 'no_answer');

    const organizer = device();
    const group = await start(0, 'channel', channel.id, organizer);
    assert.equal(rooms.values().next().value.maxParticipants, 8);
    await assert.rejects(calls.conversation(ids[10], 'channel', channel.id), code('NOT_FOUND'));
    const members = new Map();
    failToken = true;
    await assert.rejects(calls.action(ids[1], group.call._id, 'join', device()), code('MEDIA_UNAVAILABLE'));
    assert.equal(await CallClaim.exists({ _id: ids[1] }), null);
    failToken = false;
    for (let i = 1; i < 8; i++) {
        const id = device(); members.set(i, id);
        await calls.action(ids[i], group.call._id, 'join', id);
    }
    await assert.rejects(calls.action(ids[8], group.call._id, 'join', device()), code('ROOM_FULL'));
    await assert.rejects(calls.action(ids[7], group.call._id, 'end', members.get(7)), code('FORBIDDEN'));
    const restored = createCallService(options);
    assert.equal((await restored.current(ids[6])).call.participantCount, 8);
    const doc = await CallSession.findById(group.call._id);
    const providerRoom = rooms.get(doc.roomName);
    const organizerIdentity = doc.participants[0].identity;
    providerRoom.identities.add(organizerIdentity);
    const event = { event: 'participant_joined', room: { name: doc.roomName } };
    await restored.onWebhook(event);
    const live = (await restored.current(ids[0])).call;
    assert.equal(live.participants[0].connected, true);
    await restored.onWebhook({ ...event, event: 'participant_left' });
    assert.equal((await restored.current(ids[0])).call.version, live.version);
    providerRoom.identities.delete(organizerIdentity);
    await restored.onWebhook(event);
    assert.equal((await restored.current(ids[0])).call.participants[0].connected, false);
    await restored.action(ids[0], group.call._id, 'leave', organizer);
    assert.equal((await restored.current(ids[6])).call.participantCount, 7);
    await restored.action(ids[0], group.call._id, 'end', device());
    assert.equal(await CallClaim.countDocuments(), 0);
    assert.equal(rooms.size, 0);
    assert.ok(notices.length > 0 && notices.every(({ value }) => !value.token && !value.media));
});
