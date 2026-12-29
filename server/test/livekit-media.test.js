import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { createLiveKitMedia } from '../services/livekit-media.js';

const config = {
    url: 'wss://media.example.test',
    apiKey: 'local-test-key',
    apiSecret: 'local-test-secret-not-a-credential',
};

const adapter = () => createLiveKitMedia(config);

test('issueToken limits the participant to one room and microphone/camera', async () => {
    const token = await adapter().issueToken({ roomName: 'call-1', identity: 'reservation-1', name: 'Sample user' });
    const claims = await new TokenVerifier(config.apiKey, config.apiSecret).verify(token);
    assert.equal(claims.sub, 'reservation-1');
    assert.equal(claims.name, undefined);
    const remaining = claims.exp - Math.floor(Date.now() / 1000);
    assert.ok(remaining > 0 && remaining <= 60);
    assert.deepEqual(claims.video, {
        roomJoin: true,
        room: 'call-1',
        canPublish: true,
        canPublishSources: ['microphone', 'camera'],
        canSubscribe: true,
        canPublishData: false,
        canUpdateOwnMetadata: false,
    });
    await assert.rejects(adapter().issueToken({ identity: 'reservation-1' }));
});

test('verifyWebhook accepts the exact signed body and rejects changed or unsigned input', async () => {
    const media = adapter();
    const body = '{"event":"participant_joined", "id":"event-1", "participant":{"identity":"reservation-1","name":"Tên thử"}}';
    const signingToken = new AccessToken(config.apiKey, config.apiSecret, { ttl: 60 });
    signingToken.sha256 = createHash('sha256').update(body).digest('base64');
    const authorization = await signingToken.toJwt();

    const event = await media.verifyWebhook(Buffer.from(body), authorization);
    assert.equal(event.event, 'participant_joined');
    assert.equal(event.id, 'event-1');
    assert.equal(event.participant.identity, 'reservation-1');
    assert.equal((await media.verifyWebhook(body, `Bearer ${authorization}`)).id, 'event-1');
    await assert.rejects(media.verifyWebhook(body.trimEnd() + '\n', authorization));
    await assert.rejects(media.verifyWebhook(body));
    await assert.rejects(media.verifyWebhook(JSON.parse(body), authorization));
});

test('room operations use the SDK, swallow only missing-resource cleanup errors, and do not contact a provider', async (t) => {
    const responses = [
        Response.json({ name: 'call-1', maxParticipants: 8 }),
        Response.json({ participants: [{ identity: 'reservation-1' }] }),
        Response.json({ code: 'not_found', msg: 'participant does not exist' }, { status: 404 }),
        Response.json({ code: 'not_found', msg: 'room does not exist' }, { status: 404 }),
        new Response('wrong endpoint', { status: 404 }),
        Response.json({ code: 'permission_denied', msg: 'not allowed' }, { status: 403 }),
    ];
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        requests.push([new URL(url).toString(), JSON.parse(options.body)]);
        assert.ok(responses.length, 'Unexpected LiveKit request');
        return responses.shift();
    });
    const media = adapter();
    assert.equal(media.url, config.url);
    assert.equal((await media.createRoom({ name: 'call-1', maxParticipants: 8 })).maxParticipants, 8);
    assert.deepEqual((await media.listParticipants('call-1')).map(({ identity }) => identity), ['reservation-1']);
    await media.removeParticipant('call-1', 'reservation-1');
    await media.deleteRoom('call-1');
    await assert.rejects(media.deleteRoom('call-1'));
    await assert.rejects(media.removeParticipant('call-1', 'reservation-1'));
    assert.equal(responses.length, 0);
    const [create, list, remove, del] = requests;
    assert.equal(create[0], 'https://media.example.test/twirp/livekit.RoomService/CreateRoom');
    assert.equal(create[1].name, 'call-1');
    assert.equal(create[1].maxParticipants, 8);
    assert.equal(list[1].room, 'call-1');
    assert.equal(remove[1].identity, 'reservation-1');
    assert.ok(BigInt(remove[1].revokeTokenTs) > 0);
    assert.equal(del[1].room, 'call-1');
});
