import { AccessToken, RoomServiceClient, TrackSource, WebhookReceiver } from 'livekit-server-sdk';

const TOKEN_TTL_SECONDS = 60;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// Do not treat proxy/routing 404s as proof that a LiveKit resource is gone.
function isMissingResource(error) {
    return error?.status === 404 && error.code === 'not_found';
}

export function createLiveKitMedia({ url, apiKey, apiSecret }) {
    if (!url || !apiKey || !apiSecret) {
        throw new Error('LiveKit URL and credentials are required');
    }
    const protocol = new URL(url).protocol;
    if (!['https:', 'http:', 'wss:', 'ws:'].includes(protocol)) {
        throw new Error('Unsupported LiveKit URL protocol');
    }

    const rooms = new RoomServiceClient(url, apiKey, apiSecret);
    const receiver = new WebhookReceiver(apiKey, apiSecret);

    return {
        url,

        createRoom({ name, maxParticipants }) {
            return rooms.createRoom({
                name,
                maxParticipants,
                emptyTimeout: 90,
                departureTimeout: 30,
            });
        },

        async issueToken({ roomName, identity }) {
            if (!roomName || !identity) throw new Error('A room and participant identity are required');
            const token = new AccessToken(apiKey, apiSecret, { identity, ttl: TOKEN_TTL_SECONDS });
            token.addGrant({
                roomJoin: true,
                room: roomName,
                canPublish: true,
                canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA],
                canSubscribe: true,
                canPublishData: false,
                canUpdateOwnMetadata: false,
            });
            return token.toJwt();
        },

        async removeParticipant(roomName, identity) {
            try {
                // On LiveKit Cloud this revokes older tokens for this reservation identity.
                const revokeTokenTs = BigInt(Math.floor(Date.now() / 1000));
                await rooms.removeParticipant(roomName, identity, { revokeTokenTs });
            } catch (error) {
                if (!isMissingResource(error)) throw error;
            }
        },

        async deleteRoom(roomName) {
            try {
                await rooms.deleteRoom(roomName);
            } catch (error) {
                if (!isMissingResource(error)) throw error;
            }
        },

        async listParticipants(roomName) {
            try { return await rooms.listParticipants(roomName); }
            catch (error) {
                if (!isMissingResource(error)) throw error;
                return [];
            }
        },

        async verifyWebhook(rawBody, authorization) {
            if ((typeof rawBody !== 'string' && !Buffer.isBuffer(rawBody)) || typeof authorization !== 'string') {
                throw new Error('LiveKit webhook requires a raw body and Authorization header');
            }
            const body = typeof rawBody === 'string' ? rawBody : utf8.decode(rawBody);
            return receiver.receive(body, authorization.trim().replace(/^Bearer\s+/i, ''));
        },
    };
}
