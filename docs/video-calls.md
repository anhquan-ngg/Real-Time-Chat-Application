# Video calls: local setup and $0 pilot

Amazing uses LiveKit Cloud for WebRTC audio and video. The Express app owns call state, membership, and permission to join; MongoDB persists that state, and Socket.IO notifies signed-in clients when it changes. Media does not pass through Express or Socket.IO. The pilot supports two people in a direct call and up to eight, including the starter, in a channel call. Rooms have a 30-minute pilot limit. Recording, screen sharing, and invitations to people outside the channel are not part of the pilot.

## Local setup

Use Node.js 22 and a MongoDB replica set. A standalone MongoDB works for existing chat features but cannot support the call-state transactions. For development, either use a separate Atlas test database or start a single-node replica set (example with Docker, from your machine):

```sh
docker run -d --name amazing-mongo-dev -p 127.0.0.1:27018:27018 mongo:8.0 --replSet rs0 --bind_ip_all --port 27018
docker exec amazing-mongo-dev mongosh --port 27018 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27018"}]})'
docker exec amazing-mongo-dev mongosh --port 27018 --eval 'db.hello().isWritablePrimary'
```

Wait until the last command returns `true` before starting Express. This example binds to loopback and is for local development only. If you use the Docker example, `mongodb://127.0.0.1:27018/amazing?replicaSet=rs0&directConnection=true` avoids discovery of an address that your host cannot resolve.

1. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env` if you do not already have those files. Set a private `JWT_KEY` and the test `DATABASE_URL`. Match `ORIGIN` to the exact frontend URL and `VITE_SERVER_URL` to the backend port. Use `localhost` consistently for both browser URLs.
2. Create or select a LiveKit **Build** project. Set the server's `LIVEKIT_URL` to its `wss://` URL and `LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` to that project's credential pair, then set `CALLS_ENABLED=true`. Without these settings chat can run with calling disabled. Never put these credentials in `VITE_*` variables, logs, or Git.
3. In `server`, run `npm ci` and `npm run dev`. In a separate terminal, in `client`, run `npm ci` and `npm run dev -- --port 5173 --strictPort`. Open `http://localhost:5173`; browser `localhost` is treated as a secure context for camera and mic. A phone opening an ordinary HTTP LAN address is not equivalent; use the HTTPS deployment for physical-device tests.
4. Use separate browser profiles for two accounts, or multiple isolated Playwright contexts. `localhost` is not reachable from LiveKit Cloud, so this setup does not validate Cloud webhook delivery. Validate that in a dedicated HTTPS deployment with test credentials and an isolated database.

## Render Free + Atlas Free + LiveKit Build

1. Create an [Atlas Free cluster](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) and a database user scoped to the app database. Allow connectivity from the app host using the narrowest network access list available. Before enabling calls, verify that the actual Atlas connection can run a multi-document transaction and that the app can initialize its call indexes.
2. Create **one** [Render Free Web Service](https://render.com/docs/free) pointing to the repository root. Use Node.js 22 (select a supported 22.x version in the runtime configuration), the Native Node runtime, and the following commands:

   | Setting | Value |
   | --- | --- |
   | Root directory | Repository root; leave Render's Root Directory empty |
   | Build command | `npm ci --prefix client --include=dev && npm run build --prefix client && npm ci --prefix server --omit=dev` |
   | Start command | `npm start --prefix server` |
   | Service URL | Use the HTTPS hostname assigned by Render; no paid domain required |

3. Set environment variables in the Render dashboard. Let Render provide `PORT`; do not reuse the local port. Leave `VITE_SERVER_URL` unset: Express serves `client/dist`, the REST API, and Socket.IO on the same origin.

   | Variable | Pilot settings |
   | --- | --- |
   | `ORIGIN` | Exact externally visible `https://…` origin, without a path or trailing slash |
   | `DATABASE_URL` | Atlas connection string for this environment |
   | `JWT_KEY` | Long random secret, different from local/test environments |
   | `SERVE_CLIENT` | `true` |
   | `UPLOADS_ENABLED` | `false` until persistent upload storage is configured |
   | `CALLS_ENABLED` | `false` during initial deployment; change to `true` when ready to test |
   | `CALLS_ALLOW_NEW` | `true` for the pilot; set `false` to stop new calls while keeping the call feature enabled |
   | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Values from the matching LiveKit Build project, on the server only |

4. In the LiveKit project, configure the webhook destination as `https://<your-render-host>/api/calls/webhook`. Use a signing key the app can verify (the configured LiveKit API credential pair). Keep the webhook server-to-server; don't add it to browser configuration. Confirm that signed events reach the handler after enabling calls. Do not share production credentials with development or use production chat data for tests.
5. Confirm HTTPS navigation, cookie-based auth, refresh on `/chat`, and Socket.IO reconnection before running video checks. Render's free service can sleep after 15 minutes without inbound traffic and take about a minute to resume; calls are not guaranteed to ring during cold starts. Do not bypass the idle policy with synthetic keep-alives. The free service's filesystem is ephemeral; the upload flag avoids relying on it for new chat files or avatars, and does not back up or migrate existing files.

### Staying within the free allowance

At the time of planning, [LiveKit Build](https://livekit.com/pricing) lists 5,000 WebRTC participant-minutes per month, 50 GB/month downstream, and 100 concurrent connections, shared across free projects as described in the [quota docs](https://docs.livekit.io/deploy/admin/quotas-and-limits/). Check the actual plan and dashboard before enabling calls. An eight-person, 30-minute call uses about 240 participant-minutes; if each attendee averages 2 Mbps downstream, it also uses about 3.6 GB. Actual usage depends on network conditions and subscriptions, so bandwidth can run out first.

- Keep a small pilot. Check both minutes and downstream on the LiveKit dashboard; at approximately 80% of either allowance, set `CALLS_ALLOW_NEW=false`. Existing calls can finish under the app's admission setting, but changing environment variables can restart the web service and interrupt signaling; check reconnection. Do not automatically upgrade the provider plan.
- When Build refuses new requests at a quota, calls may be temporarily unavailable while chat still works. Keep Render's service, network/build limits, and Atlas limits in view as well; free tiers do not promise uninterrupted service. A paid service is not required for the planned pilot, but free plan limits can change.
- Render's one public HTTP port is suitable for API/WebSocket signaling, not for self-hosting an SFU. Self-hosted LiveKit needs public ICE/TURN network access, including [WebRTC UDP ports and TCP/TURN fallbacks](https://docs.livekit.io/transport/self-hosting/ports-firewall/). The pilot keeps media on LiveKit Cloud.

## API contract

Routes are under `/api/calls`. The browser uses the existing signed-in session cookie and same-origin requests when deployed; mutations must come from an allowed origin. The webhook uses LiveKit verification instead of user authentication.

| Method and path | Input | Success body |
| --- | --- | --- |
| `GET /api/calls/config` | — | `{ "enabled": true }` (or `false`) |
| `GET /api/calls/current` | — | `{ "call": <snapshot or null> }` (includes an incoming direct call, when applicable) |
| `GET /api/calls/conversation/:kind/:id` | `kind` is `dm` or `channel`; `id` is the other user's ID or the channel ID | `{ "call": <snapshot or null> }` |
| `POST /api/calls` | `{ "kind": "dm" or "channel", "targetId": "…", "deviceId": "…", "requestId": "…" }` | `{ "call": <snapshot>, "media"?: { "url": "…", "token": "…" } }` |
| `POST /api/calls/:callId/:action` | `{ "deviceId": "…" }`; `action` is `accept`, `decline`, `cancel`, `join`, `leave`, or `end` | `{ "call": <snapshot>, "media"?: { "url": "…", "token": "…" } }` |
| `POST /api/calls/webhook` | LiveKit-signed request; raw body required for verification | Success status when accepted |

- Use a stable `deviceId` per active browser tab. Reuse a `requestId` when retrying the same start request; use a new one for a different attempt.
- For a DM, the caller starts and the callee can accept or decline; the caller can cancel while ringing. Join is for connecting to an active call. For a channel, eligible members see the active call and can join without an incoming ring. Leave only removes your participation; end ends the call for everyone and is checked server-side.
- A snapshot represents application state (`ringing`, `active`, `ended`), not proof that media is connected. Socket.IO `call:updated` is a notification to refetch the current or conversation snapshot; recover from missed or out-of-order notifications by fetching authoritative state after reconnect.
- `media.token` is a short-lived, room-scoped credential. Use it only to connect the LiveKit browser SDK; never log it, cache it, place it in a chat message, or broadcast it over Socket.IO.

## Local regression tests

Run from the repository root after `npm ci` in both directories. Set `CALL_TEST_MONGO` to a dedicated localhost replica-set URI to include the MongoDB integration test (it creates a separate test database). Without that variable the database test is skipped. No real LiveKit credentials are used by these tests.

```powershell
$env:CALL_TEST_MONGO = 'mongodb://127.0.0.1:27017/?replicaSet=rs0'
node --test server/test/*.test.js client/src/components/call/media.test.js
```

## Verification before inviting users

| Area | Checks |
| --- | --- |
| API and state | Test on a dedicated replica set. Verify simultaneous starts, double accept from different tabs, decline/timeout, unauthorized and nonmember requests, provider failure, webhook retry, restart recovery, and an attempted ninth group participant. Ensure a two-person DM and channel messages still work without calls enabled. |
| Browser | Check camera/mic permissions, joining with camera off, mic mute, video toggle, autoplay recovery, switching conversations, reload/reconnect, end/leave, and that browser camera/mic use ends. Repeat with light/dark and English/Vietnamese. |
| Real Internet | Use actual devices and two different networks (e.g. Wi-Fi and 4G/5G); include desktop Chrome or Firefox, Safari on iOS and Chrome on Android. Run an eight-person, ten-minute call. Test a restricted network with direct UDP blocked and verify that media connects via the provider fallback; also test switching networks and check actual WebRTC connection stats. Local fake devices do not establish that TURN or hardware works. |
| Operations | Verify signed webhook delivery, sleep/wake, quota/provider-unavailable UI, ongoing chat during a call outage, absence of leaked tokens or media in logs, and that every service remains on the selected free plan. |
