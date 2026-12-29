import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import authRoutes from './routes/AuthRoutes.js';
import contactRoutes from './routes/ContactRoutes.js';
import setupSocket, { isAllowedOrigin, isUserOnline, notifyUsers } from './socket.js';
import messagesRoutes from './routes/MessagesRoute.js';
import channelRoutes from './routes/ChannelRoutes.js';
import { createCallRoutes } from './routes/CallRoutes.js';
import { createCallService } from './services/call-service.js';
import { CallClaim, CallSession } from './models/CallSessionModel.js';

dotenv.config();
const app = express();
const port = process.env.PORT || 3001;
let calls;
let media;
app.locals.endChannelCall = (id) => calls?.endChannel(id);
app.locals.endLoginCall = (userId, sessionKey) => calls?.endLogin(userId, sessionKey);
app.use(cors({ origin: (origin, callback) => callback(null, isAllowedOrigin(origin)), methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], credentials: true }));

// LiveKit verifies the exact request body. This route must precede express.json().
app.post('/api/calls/webhook', express.raw({ type: 'application/webhook+json', limit: '64kb' }), async (req, res) => {
    if (!calls || !media) return res.sendStatus(503);
    let event;
    try { event = await media.verifyWebhook(req.body, req.get('Authorization')); }
    catch { return res.sendStatus(401); }
    try { await calls.onWebhook(event); return res.sendStatus(204); }
    catch { return res.sendStatus(503); }
});

if (process.env.UPLOADS_ENABLED !== 'false') {
    app.use('/uploads/profiles', express.static('uploads/profiles'));
    app.use('/uploads/files', express.static('uploads/files'));
} else {
    app.post(['/api/auth/add-profile-image', '/api/messages/upload-file'], (_req, res) => res.status(503).json({ code: 'UPLOADS_DISABLED' }));
    app.use('/uploads', (_req, res) => res.sendStatus(404));
}
app.use(cookieParser());
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/contacts', contactRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/channel', channelRoutes);
app.use('/api/calls', createCallRoutes(() => calls));
app.use('/api', (_req, res) => res.sendStatus(404));
if (process.env.SERVE_CLIENT === 'true') {
    const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
    app.use(express.static(dist));
    app.get(['/', '/auth', '/chat', '/profile'], (_req, res) => res.sendFile(join(dist, 'index.html')));
}

const server = app.listen(port, () => console.log(`Server started on port ${port}`));
setupSocket(server);
mongoose.connect(process.env.DATABASE_URL)
    .then(async () => {
        console.log('Connected to DB successfully.');
        if (process.env.CALLS_ENABLED !== 'true') return;
        // Fail closed on standalone MongoDB; other app features can still run locally.
        const topology = await mongoose.connection.db.admin().command({ hello: 1 });
        if (!topology.setName) throw new Error('Video calling requires a MongoDB replica set');
        const { createLiveKitMedia } = await import('./services/livekit-media.js');
        media = createLiveKitMedia({ url: process.env.LIVEKIT_URL, apiKey: process.env.LIVEKIT_API_KEY, apiSecret: process.env.LIVEKIT_API_SECRET });
        await Promise.all([CallSession.createIndexes(), CallClaim.createIndexes()]);
        calls = createCallService({ media, isUserOnline, notifyUsers, allowNew: process.env.CALLS_ALLOW_NEW !== 'false' });
        await calls.sweep();
        setInterval(() => void calls.sweep(), 8_000).unref();
        console.log('Video calling enabled.');
    })
    .catch((error) => console.error('Database or video call initialization failed', error.name, error.code ?? ''));
