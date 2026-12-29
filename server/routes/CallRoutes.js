import express from 'express';
import { verifyToken } from '../middlewares/AuthMiddleware.js';
import { isAllowedOrigin } from '../socket.js';
import { CallError } from '../services/call-service.js';

export function createCallRoutes(getService) {
    const router = express.Router();
    const limits = new Map();
    router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/config', (_req, res) => res.json({ enabled: Boolean(getService()) }));
    router.use(verifyToken);
    router.use((req, res, next) => {
        if (!getService()) return res.status(503).json({ code: 'CALLS_DISABLED' });
        if (req.method === 'GET') return next();
        if (!isAllowedOrigin(req.get('Origin'))) return res.status(403).json({ code: 'FORBIDDEN' });
        const now = Date.now();
        if (limits.size >= 512) for (const [key, limit] of limits) if (limit.until <= now) limits.delete(key);
        let limit = limits.get(req.userId);
        if (!limit || limit.until <= now) {
            if (!limit && limits.size >= 4096) return res.status(429).json({ code: 'RATE_LIMITED' });
            limit = { count: 0, creates: 0, until: now + 60_000 };
            limits.set(req.userId, limit);
        }
        if (req.path === '/' && ++limit.creates > 8) return res.status(429).json({ code: 'RATE_LIMITED' });
        if (++limit.count > 40) return res.status(429).json({ code: 'RATE_LIMITED' });
        return next();
    });
    const handle = (run) => async (req, res) => {
        try { res.json(await run(getService(), req)); }
        catch (error) {
            if (error instanceof CallError) return res.status(error.status).json({ code: error.code });
            console.error('Call request failed', error.name);
            return res.status(503).json({ code: 'CALL_NOT_READY' });
        }
    };
    router.get('/current', handle((calls, req) => calls.current(req.userId)));
    router.get('/conversation/:kind/:id', handle((calls, req) => calls.conversation(req.userId, req.params.kind, req.params.id)));
    router.post('/', handle((calls, req) => calls.start(req.userId, req.body ?? {}, req.authSession.key)));
    router.post('/:id/:action', handle((calls, req) => calls.action(req.userId, req.params.id, req.params.action, req.body?.deviceId, req.authSession.key)));
    return router;
}
