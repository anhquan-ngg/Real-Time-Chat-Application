import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { createCallRoutes } from '../routes/CallRoutes.js';
import { CallError } from '../services/call-service.js';

const userId = '000000000000000000000001';
const origin = 'http://localhost:5173';

test('call routes enforce the feature flag, authenticated cookie, browser origin and no-store', async (t) => {
    process.env.JWT_KEY = 'non-production-call-route-fixture';
    process.env.ORIGIN = origin;
    const app = express();
    app.use(cookieParser(), express.json());
    let service;
    app.use('/api/calls', createCallRoutes(() => service));
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/calls`;
    const cookie = `jwt=${jwt.sign({ userId }, process.env.JWT_KEY, { expiresIn: 60 })}`;
    assert.deepEqual(await fetch(`${url}/config`).then((r) => r.json()), { enabled: false });
    assert.equal((await fetch(`${url}/current`, { headers: { cookie } })).status, 503);
    const mutations = [];
    service = {
        current: async () => ({ call: null }),
        start: async (id, body, sessionKey) => { mutations.push({ id, body, sessionKey }); return { call: null }; },
        action: async () => { throw new CallError(409, 'ROOM_FULL'); },
    };
    assert.equal((await fetch(`${url}/current`)).status, 401);
    const result = await fetch(`${url}/current`, { headers: { cookie } });
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await result.json(), { call: null });
    const send = (path, requestOrigin) => fetch(`${url}${path}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(requestOrigin && { origin: requestOrigin }) }, body: '{"kind":"channel"}' });
    assert.deepEqual(await (await send('', 'https://untrusted.example.test')).json(), { code: 'FORBIDDEN' });
    assert.equal((await send('', undefined)).status, 403);
    assert.equal(mutations.length, 0);
    assert.equal((await send('', origin)).status, 200);
    assert.equal(mutations[0].id, userId);
    assert.equal(mutations[0].sessionKey.length, 64);
    const full = await send('/room/join', origin);
    assert.equal(full.status, 409);
    assert.deepEqual(await full.json(), { code: 'ROOM_FULL' });
});
