import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/UserModel.js';
import Channel from '../models/ChannelModel.js';
import { CallClaim, CallSession } from '../models/CallSessionModel.js';
import { channelMembership, channelUserIds } from './channel-access.js';

const ringMs = 30_000, joinMs = 45_000, reconnectMs = 20_000, roomMs = 1_800_000;
const after = (ms) => new Date(Date.now() + ms);
const expired = (date) => date != null && date <= Date.now();
const unavailable = (call) => !call.live || expired(call.endsAt) || expired(call.ringUntil);
const size = (kind) => kind === 'dm' ? 2 : 8;
const oid = (value) => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const nonce = (value) => typeof value === 'string' && /^[\w-]{16,80}$/.test(value);
const keyFor = (kind, user, target) => kind === 'dm' ? `dm:${[user, target].sort().join(':')}` : `channel:${target}`;
const txn = (callback) => mongoose.connection.transaction(callback, { writeConcern: { w: 'majority' } });
const nameFor = (user) => [user.firstName, user.lastName].filter(Boolean).join(' ').slice(0, 100);
export class CallError extends Error {
    constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const reject = (status, code) => { throw new CallError(status, code); };
const snapshot = (call, userId, admin = false) => ({
    _id: call.id, kind: call.kind, targetId: call.targetId, callerId: call.callerId, peerId: call.peerId,
    state: call.state, version: call.version, label: call.label, reason: call.reason,
    endsAt: call.endsAt, ringUntil: call.ringUntil, participantCount: call.participants.length,
    participants: call.participants.map((p) => ({ userId: p.userId, name: p.name, mediaIdentity: p.identity, connected: p.connected, ...(p.userId === userId && { deviceId: p.deviceId }) })),
    canEnd: call.kind === 'dm' || call.callerId === userId || admin,
});

export function createCallService({ media, isUserOnline, notifyUsers, allowNew = true, log = console }) {
    let sweeping = false;
    let cursor;

    async function authorize(call, userId, session = null) {
        if (call.kind === 'dm') {
            if (call.callerId !== userId && call.peerId !== userId) reject(404, 'NOT_FOUND');
            return false;
        }
        const channel = await Channel.findOne(channelMembership(call.targetId, userId)).select('admin').session(session);
        if (!channel) reject(404, 'NOT_FOUND');
        return String(channel.admin) === userId;
    }
    async function notify(call) {
        try {
            const channel = call.kind === 'channel' && await Channel.findById(call.targetId).select('admin members');
            const users = call.kind === 'dm' ? [call.callerId, call.peerId] : channel ? channelUserIds(channel) : call.participants.map((p) => p.userId);
            notifyUsers(users, { callId: call.id, kind: call.kind, targetId: call.targetId, version: call.version, ...(call.reason && { reason: call.reason }) });
        } catch { log.warn('Call notification pending', call.id); }
    }
    async function end(call, reason, session) {
        Object.assign(call, { live: false, state: 'ended', reason, endedAt: new Date(), version: call.version + 1 });
        await call.save({ session });
        await CallClaim.deleteMany({ callId: call._id }, { session });
    }
    async function release(call, slot, session) {
        call.participants = call.participants.filter((p) => p.userId !== slot.userId);
        if (slot.identity) call.evictions.push({ identity: slot.identity, until: after(180_000) });
        if (!call.participants.length) call.emptyUntil = after(reconnectMs);
        await CallClaim.deleteOne({ _id: slot.userId, callId: call._id }, { session });
    }
    async function closeRoom(call) {
        try {
            await media.deleteRoom(call.roomName);
            await CallSession.updateOne({ _id: call._id, live: false }, { $set: { providerStatus: 'closed', purgeAt: after(86_400_000) } });
        } catch { log.warn('Call room cleanup pending', call.id); }
    }
    async function terminate(id, reason, condition = () => true) {
        const call = await txn(async (session) => {
            const call = await CallSession.findById(id).session(session);
            if (!call?.live || !condition(call)) return null;
            await end(call, reason, session);
            return call;
        });
        if (call) await Promise.all([notify(call), closeRoom(call)]);
        return call;
    }
    async function provide(call, userId, deviceId) {
        const slot = call.participants.find((p) => p.userId === userId && p.deviceId === deviceId);
        if (!slot?.identity || expired(slot.deadline) || call.state !== 'active' || unavailable(call)) reject(409, 'CALL_NOT_READY');
        await authorize(call, userId);
        let token;
        try {
            // Do not send chat IDs, email addresses or profile names to the media provider.
            token = await media.issueToken({ roomName: call.roomName, identity: slot.identity });
        } catch { reject(503, 'MEDIA_UNAVAILABLE'); }
        const valid = await CallSession.exists({ _id: call._id, live: true, endsAt: { $gt: new Date() }, participants: { $elemMatch: { identity: slot.identity } } });
        if (!valid) reject(409, 'CALL_ENDED');
        return { token, url: media.url };
    }
    async function start(userId, { kind, targetId, deviceId, requestId }, sessionKey) {
        if (!['dm', 'channel'].includes(kind) || !oid(targetId) || !nonce(deviceId) || !nonce(requestId)) reject(400, 'INVALID_REQUEST');
        targetId = targetId.toLowerCase();
        if (kind === 'dm' && targetId === userId) reject(400, 'INVALID_REQUEST');
        const key = keyFor(kind, userId, targetId);
        const earlier = await CallSession.findOne({ callerId: userId, requestId });
        if (earlier) {
            const admin = await authorize(earlier, userId);
            const slot = earlier.participants.find((p) => p.userId === userId);
            if (earlier.key !== key || slot?.deviceId !== deviceId || slot.sessionKey !== sessionKey) reject(409, 'DEVICE_IN_USE');
            if (unavailable(earlier)) reject(409, 'CALL_ENDED');
            if (earlier.providerStatus !== 'ready') reject(409, 'CALL_NOT_READY');
            return { call: snapshot(earlier, userId, admin), ...(kind === 'channel' && { media: await provide(earlier, userId, deviceId) }) };
        }
        if (!allowNew) reject(503, 'CALLS_PAUSED');
        let data;
        try {
            data = await txn(async (session) => {
                const caller = await User.findById(userId).select('firstName lastName profileSetup').session(session);
                if (!caller?.profileSetup) reject(403, 'FORBIDDEN');
                const participant = { userId, deviceId, sessionKey, identity: randomUUID(), name: nameFor(caller) };
                const call = new CallSession({ kind, targetId, key, callerId: userId, requestId, roomName: `call-${randomUUID()}`, state: kind === 'dm' ? 'ringing' : 'active', participants: [participant], provisionBy: after(30_000) });
                const admin = await authorizeStart(call, session);
                await call.save({ session });
                await CallClaim.insertMany(call.participants.map((p) => ({ _id: p.userId, callId: call._id })), { session });
                return { call, admin };
            });
        } catch (error) {
            if (error.code === 11000) {
                if (await CallSession.exists({ callerId: userId, requestId })) return start(userId, { kind, targetId, deviceId, requestId }, sessionKey);
                reject(409, 'USER_BUSY');
            }
            throw error;
        }
        let { call } = data;
        try {
            await media.createRoom({ name: call.roomName, maxParticipants: size(kind) });
            const dates = kind === 'dm' ? { ringUntil: after(ringMs) } : { endsAt: after(roomMs), 'participants.0.deadline': after(joinMs) };
            const ready = await CallSession.findOneAndUpdate({ _id: call._id, live: true, providerStatus: 'pending', provisionBy: { $gt: new Date() } }, { $set: { providerStatus: 'ready', ...dates }, $inc: { version: 1 } }, { new: true });
            if (!ready) throw new Error('Expired provisioning');
            call = ready;
            const credentials = kind === 'channel' ? await provide(call, userId, deviceId) : null;
            await notify(call);
            return { call: snapshot(call, userId, data.admin), ...(credentials && { media: credentials }) };
        } catch {
            if (!await terminate(call.id, 'media_unavailable')) await closeRoom(call);
            reject(503, 'MEDIA_UNAVAILABLE');
        }
    }
    async function authorizeStart(call, session) {
        if (call.kind === 'dm') {
            const peer = await User.findById(call.targetId).select('firstName lastName profileSetup').session(session);
            if (!peer?.profileSetup) reject(404, 'NOT_FOUND');
            if (!isUserOnline(call.targetId)) reject(409, 'USER_OFFLINE');
            call.peerId = call.targetId;
            call.participants.push({ userId: call.targetId, name: nameFor(peer) });
            return false;
        }
        const channel = await Channel.findOne(channelMembership(call.targetId, call.callerId)).select('admin name').session(session);
        if (!channel) reject(404, 'NOT_FOUND');
        call.label = channel.name;
        return String(channel.admin) === call.callerId;
    }
    async function action(userId, id, name, deviceId, sessionKey) {
        if (!oid(id) || !nonce(deviceId) || !['accept', 'decline', 'cancel', 'join', 'leave', 'end'].includes(name)) reject(400, 'INVALID_REQUEST');
        let result;
        try {
            result = await txn(async (session) => {
                const call = await CallSession.findById(id).session(session);
                if (!call) reject(404, 'NOT_FOUND');
                const admin = await authorize(call, userId, session);
                const result = { call, admin };
                if (!call.live && ['end', 'leave', 'cancel', 'decline'].includes(name)) return result;
                if (unavailable(call)) reject(409, 'CALL_ENDED');
                if (call.providerStatus !== 'ready') reject(409, 'CALL_NOT_READY');
                const slot = call.participants.find((p) => p.userId === userId);
                if (slot?.deviceId && (slot.deviceId !== deviceId || slot.sessionKey !== sessionKey)) reject(409, 'DEVICE_IN_USE');
                if (['decline', 'cancel', 'end'].includes(name) || (name === 'leave' && call.kind === 'dm')) {
                    if (name === 'decline' || name === 'cancel') {
                        if (call.kind !== 'dm' || call.state !== 'ringing' || userId !== (name === 'decline' ? call.peerId : call.callerId)) reject(409, 'CALL_NOT_READY');
                    } else {
                        if (call.state !== 'active') reject(409, 'CALL_NOT_READY');
                        if (call.kind === 'channel' && !admin && call.callerId !== userId) reject(403, 'FORBIDDEN');
                    }
                    await end(call, ({ decline: 'declined', cancel: 'cancelled' })[name] ?? 'ended', session);
                    return { ...result, changed: true, close: true };
                }
                if (name === 'leave') {
                    if (!slot) return result;
                    await release(call, slot, session);
                    call.version++;
                    await call.save({ session });
                    return { ...result, changed: true, evict: slot.identity };
                }
                if (name === 'accept') {
                    if (call.kind !== 'dm' || userId !== call.peerId) reject(403, 'FORBIDDEN');
                    if (call.state === 'active' && slot?.deviceId === deviceId) return { ...result, media: true };
                    if (call.state !== 'ringing' || !slot) reject(409, 'CALL_NOT_READY');
                    call.state = 'active'; call.ringUntil = undefined; call.endsAt = after(roomMs);
                    for (const member of call.participants) member.deadline = after(joinMs);
                } else if (call.state !== 'active') reject(409, 'CALL_NOT_READY');
                if (slot?.deviceId) return { ...result, media: true };
                if (call.participants.length >= size(call.kind) && !slot) reject(409, 'ROOM_FULL');
                const user = await User.findById(userId).select('firstName lastName profileSetup').session(session);
                if (!user?.profileSetup) reject(403, 'FORBIDDEN');
                const assigned = { userId, deviceId, sessionKey, identity: randomUUID(), name: nameFor(user), deadline: after(joinMs) };
                if (slot) Object.assign(slot, assigned);
                else {
                    await CallClaim.create([{ _id: userId, callId: call._id }], { session });
                    call.participants.push(assigned);
                }
                call.emptyUntil = undefined; call.version++;
                await call.save({ session });
                return { ...result, changed: true, media: true, reserved: !slot };
            });
        } catch (error) {
            if (error.code === 11000) reject(409, 'USER_BUSY');
            throw error;
        }
        const { call, admin } = result;
        let credentials;
        if (result.media) {
            try { credentials = await provide(call, userId, deviceId); }
            catch (error) {
                if (error.code === 'MEDIA_UNAVAILABLE') {
                    if (name === 'accept' && result.changed) await terminate(call.id, 'media_unavailable');
                    else if (result.reserved) await action(userId, id, 'leave', deviceId, sessionKey);
                }
                throw error;
            }
        }
        if (result.changed) await notify(call);
        if (result.close) await closeRoom(call);
        if (result.evict) await evict(call, result.evict);
        return { call: snapshot(call, userId, admin), ...(credentials && { media: credentials }) };
    }
    async function current(userId) {
        const claim = await CallClaim.findById(userId);
        const call = claim && await CallSession.findById(claim.callId);
        if (!call || unavailable(call) || call.providerStatus !== 'ready') return { call: null };
        try { return { call: snapshot(call, userId, await authorize(call, userId)) }; }
        catch (error) { if (error instanceof CallError && error.status === 404) return { call: null }; throw error; }
    }
    async function conversation(userId, kind, targetId) {
        if (!['dm', 'channel'].includes(kind) || !oid(targetId)) reject(400, 'INVALID_REQUEST');
        const call = await CallSession.findOne({ key: keyFor(kind, userId, targetId.toLowerCase()), live: true, providerStatus: 'ready' });
        if (!call || unavailable(call)) return { call: null };
        return { call: snapshot(call, userId, await authorize(call, userId)) };
    }
    async function endLogin(userId, sessionKey) {
        const call = await CallSession.findOne({ live: true, participants: { $elemMatch: { userId, sessionKey } } });
        const slot = call?.participants.find((p) => p.userId === userId && p.sessionKey === sessionKey);
        if (!slot) return;
        if (call.kind === 'dm' || call.providerStatus === 'pending') {
            await terminate(call.id, 'ended', (latest) => latest.participants.some((p) => p.userId === userId && p.sessionKey === sessionKey));
        } else {
            await action(userId, call.id, 'leave', slot.deviceId, sessionKey);
        }
    }
    async function endChannel(channelId) {
        const call = await CallSession.findOne({ key: `channel:${channelId}`, live: true });
        if (call) await terminate(call.id, 'channel_deleted');
    }
    async function evict(call, identity) {
        try { await media.removeParticipant(call.roomName, identity); }
        catch { log.warn('Call participant cleanup pending', call.id); }
    }
    async function reconcile(call) {
        const found = new Set((await media.listParticipants(call.roomName)).map((p) => p.identity));
        const update = await txn(async (session) => {
            const latest = await CallSession.findById(call.id).session(session);
            if (!latest?.live || latest.state !== 'active' || latest.version !== call.version) return null;
            let changed = false;
            for (const slot of [...latest.participants]) {
                if (found.has(slot.identity)) {
                    if (!slot.connected) { slot.connected = true; slot.deadline = undefined; changed = true; }
                } else if (slot.connected) {
                    slot.connected = false; slot.deadline = after(reconnectMs); changed = true;
                } else if (expired(slot.deadline)) {
                    if (latest.kind === 'dm') { await end(latest, 'disconnected', session); return latest; }
                    await release(latest, slot, session); changed = true;
                }
            }
            if (latest.evictions.some((item) => expired(item.until))) {
                latest.evictions = latest.evictions.filter((item) => !expired(item.until)); changed = true;
            }
            if (!changed) return null;
            latest.version++;
            await latest.save({ session });
            return latest;
        });
        for (const item of (update ?? call).evictions) if (found.has(item.identity)) await evict(call, item.identity);
        if (update) {
            await notify(update);
            if (!update.live) await closeRoom(update);
        }
    }
    async function onWebhook(event) {
        if (!event.room?.name || !['room_started', 'room_finished', 'participant_joined', 'participant_left', 'participant_connection_aborted'].includes(event.event)) return;
        const call = await CallSession.findOne({ roomName: event.room.name });
        if (!call) return;
        if (!call.live) { if (event.event !== 'room_finished') await closeRoom(call); return; }
        if (call.state === 'active' && call.providerStatus === 'ready') await reconcile(call);
    }
    async function sweep() {
        if (sweeping) return;
        sweeping = true;
        try {
            const now = new Date();
            const out = await CallSession.find({ live: true, $or: [{ ringUntil: { $lte: now } }, { endsAt: { $lte: now } }, { emptyUntil: { $lte: now } }, { providerStatus: 'pending', provisionBy: { $lte: now } }] }).limit(20);
            for (const call of out) {
                const reason = call.providerStatus === 'pending' ? 'media_unavailable' : call.state === 'ringing' ? 'no_answer' : expired(call.endsAt) ? 'time_limit' : 'ended';
                await terminate(call.id, reason, (latest) => unavailable(latest) || (!latest.participants.length && expired(latest.emptyUntil)) || (latest.providerStatus === 'pending' && expired(latest.provisionBy)));
            }
            const orphaned = await CallSession.find({ live: false, providerStatus: { $ne: 'closed' } }).sort({ updatedAt: 1 }).limit(8);
            await Promise.all(orphaned.map(closeRoom));
            const rooms = await CallSession.find({ live: true, state: 'active', providerStatus: 'ready', ...(cursor && { _id: { $gt: cursor } }) }).sort('_id').limit(12);
            cursor = rooms.length === 12 ? rooms.at(-1)._id : undefined;
            for (const call of rooms) {
                try {
                    if (call.kind === 'channel' && !await Channel.exists({ _id: call.targetId })) await terminate(call.id, 'channel_deleted');
                    else await reconcile(call);
                } catch { log.warn('Call presence check pending', call.id); }
            }
        } catch { log.warn('Call maintenance failed'); }
        finally { sweeping = false; }
    }
    return { start, action, current, conversation, endChannel, endLogin, onWebhook, sweep };
}
