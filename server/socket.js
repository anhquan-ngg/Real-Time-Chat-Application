import { Server as SocketIOServer } from 'socket.io';
import cookieParser from 'cookie-parser';
import Message from './models/MessagesModel.js';
import Channel from './models/ChannelModel.js';
import User from './models/UserModel.js';
import { revokeSession, verifySession } from './middlewares/AuthMiddleware.js';
import { channelMembership, channelUserIds } from './services/channel-access.js';

const parseCookies = cookieParser();
const personFields = 'id email firstName lastName image color';
const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const userRoom = (id) => `user:${String(id).toLowerCase()}`;
const sessionRoom = (key) => `session:${key}`;
let io;

function allowedOrigins() {
    return (process.env.ORIGIN ?? '').split(',').map((value) => value.trim().replace(/\/$/, '')).filter(Boolean);
}

export const isAllowedOrigin = (origin) => typeof origin === 'string' && allowedOrigins().includes(origin);

function allowRequest(req, callback) {
    const { origin, host, referer, 'sec-fetch-site': fetchSite } = req.headers;
    if (origin !== undefined) return callback(null, isAllowedOrigin(origin));
    // Same-origin browser polling can omit Origin. Require browser same-origin evidence
    // and an explicitly configured public host; never infer the allowlist from headers.
    const fromAllowedHost = allowedOrigins().some((value) => {
        try {
            const allowed = new URL(value);
            if (allowed.host !== host) return false;
            return fetchSite === 'same-origin' || (fetchSite === undefined && referer && new URL(referer).origin === allowed.origin);
        } catch { return false; }
    });
    return callback(null, req.method === 'GET' && fromAllowedHost);
}

const emitToUsers = (ids, event, payload) => {
    if (io && ids.length) io.to(ids.map(userRoom)).emit(event, payload);
};

export const notifyUsers = (ids, payload) => emitToUsers(ids, 'call:updated', payload);
export const isUserOnline = (id) => Boolean(io?.of('/').adapter.rooms.get(userRoom(id))?.size);
export function disconnectSession(token) {
    const key = revokeSession(token);
    if (key) io?.in(sessionRoom(key)).disconnectSockets(true);
    return key;
}

function messageFields(message) {
    if (message?.messageType === 'text' && typeof message.content === 'string' && message.content.trim()) {
        return { messageType: 'text', content: message.content };
    }
    if (message?.messageType === 'file' && typeof message.fileUrl === 'string' && message.fileUrl) {
        return { messageType: 'file', fileUrl: message.fileUrl };
    }
    return null;
}

async function sendMessage(message, sender) {
    const fields = messageFields(message);
    if (!fields || !isId(message.recipient) || message.recipient.toLowerCase() === sender ||
        !await User.exists({ _id: message.recipient })) return;
    const created = await Message.create({ ...fields, sender, recipient: message.recipient });
    const data = await created.populate([{ path: 'sender', select: personFields }, { path: 'recipient', select: personFields }]);
    if (data.sender && data.recipient) emitToUsers([sender, message.recipient], 'receiveMessage', data);
}

async function sendChannelMessage(message, sender) {
    const fields = messageFields(message);
    if (!fields || !isId(message.channelId)) return;
    const filter = channelMembership(message.channelId, sender);
    if (!await Channel.exists(filter)) return;
    const created = await Message.create({ ...fields, sender });
    const channel = await Channel.findOneAndUpdate(filter, { $push: { messages: created._id } }).select('admin members');
    if (!channel) {
        // Membership or the channel changed while the message was being written.
        await Message.deleteOne({ _id: created._id });
        return;
    }
    const data = await created.populate('sender', personFields);
    if (data.sender) emitToUsers(channelUserIds(channel), 'receive-channel-message', { ...data.toObject(), channelId: String(channel._id) });
}

export default function setupSocket(server) {
    io = new SocketIOServer(server, {
        cors: {
            origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
            methods: ['GET', 'POST'],
            credentials: true,
        },
        allowRequest,
    });
    io.use((socket, next) => {
        parseCookies(socket.request, {}, (error) => {
            if (error) return next(new Error('Unauthorized'));
            try {
                socket.data.session = verifySession(socket.request.cookies?.jwt);
            } catch {
                return next(new Error('Unauthorized'));
            }
            return next();
        });
    });
    io.on('connection', (socket) => {
        const session = socket.data.session;
        const timer = setTimeout(() => socket.disconnect(true), Math.max(1, session.expiresAt - Date.now())).unref();
        socket.once('disconnect', () => clearTimeout(timer));
        socket.join([userRoom(session.userId), sessionRoom(session.key)]);

        const handle = (send) => async (message) => {
            if (session.expiresAt <= Date.now()) return socket.disconnect(true);
            try {
                await send(message, session.userId);
            } catch (error) {
                // Avoid emitting private payloads or logging message body and cookies.
                console.error('Realtime chat write failed', error?.name ?? 'Error');
            }
        };
        socket.on('sendMessage', handle(sendMessage));
        socket.on('send-channel-message', handle(sendChannelMessage));
    });
    return io;
}
