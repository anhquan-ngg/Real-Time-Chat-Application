import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import setupSocket, { disconnectSession, isUserOnline, notifyUsers } from '../socket.js';
import { verifySession } from '../middlewares/AuthMiddleware.js';

const { io: connect } = createRequire(new URL('../../client/package.json', import.meta.url))('socket.io-client');
const userId = '000000000000000000000001';
const otherUserId = '000000000000000000000002';
const secret = 'local-test-secret-only';

function sign(id, key, options = {}) {
    return jwt.sign({ userId: id }, secret, { expiresIn: 1800, jwtid: key, ...options });
}

test('socket uses the verified login, delivers to multiple tabs and revokes only that session', { timeout: 10_000 }, async (t) => {
    const originalOrigin = process.env.ORIGIN;
    const originalKey = process.env.JWT_KEY;
    process.env.JWT_KEY = secret;
    const server = createServer();
    const sockets = [];
    const io = setupSocket(server);
    t.after(async () => {
        for (const socket of sockets) socket.close();
        await io.close();
        if (originalOrigin === undefined) delete process.env.ORIGIN;
        else process.env.ORIGIN = originalOrigin;
        if (originalKey === undefined) delete process.env.JWT_KEY;
        else process.env.JWT_KEY = originalKey;
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    process.env.ORIGIN = origin;
    const cookie = sign(userId, 'one-login');
    const separateLogin = sign(userId, 'other-login');
    assert.throws(() => verifySession(sign(userId, 'expired', { expiresIn: -1 })));

    const createSocket = (headers) => {
        const socket = connect(origin, { autoConnect: false, reconnection: false, forceNew: true, extraHeaders: headers });
        sockets.push(socket);
        return socket;
    };
    for (const headers of [{ Origin: origin }, { Origin: 'https://other.example.test', Cookie: `jwt=${cookie}` }]) {
        const socket = createSocket(headers);
        const rejected = once(socket, 'connect_error');
        socket.connect();
        const [error] = await rejected;
        assert.ok(error instanceof Error);
        socket.disconnect();
    }

    const first = createSocket({ Origin: origin, Cookie: `jwt=${cookie}` });
    const second = createSocket({ 'Sec-Fetch-Site': 'same-origin', Cookie: `jwt=${cookie}` });
    const third = createSocket({ Origin: origin, Cookie: `jwt=${separateLogin}` });
    await Promise.all([first, second, third].map((socket) => {
        const connected = once(socket, 'connect');
        socket.connect();
        return connected;
    }));
    assert.equal(isUserOnline(userId), true);
    assert.equal(isUserOnline(otherUserId), false);
    const delivery = [first, second, third].map((socket) => once(socket, 'call:updated'));
    notifyUsers([userId, userId], { id: 'call-fixture' });
    for (const [payload] of await Promise.all(delivery)) assert.deepEqual(payload, { id: 'call-fixture' });

    const disconnected = [first, second].map((socket) => once(socket, 'disconnect'));
    disconnectSession(cookie);
    await Promise.all(disconnected);
    assert.equal(third.connected, true);
    assert.equal(isUserOnline(userId), true);
    assert.throws(() => verifySession(cookie));
    assert.equal(verifySession(separateLogin).userId, userId);
});
