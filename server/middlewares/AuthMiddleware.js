import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';

const sessionLifetime = 3 * 24 * 60 * 60; // seconds, matching the login cookie lifetime
const revokedSessions = new Map();

export function verifySession(token) {
    if (typeof token !== 'string' || !token) throw new Error('Missing session');
    const payload = jwt.verify(token, process.env.JWT_KEY, { algorithms: ['HS256'] });
    if (!payload || !/^[a-f\d]{24}$/i.test(payload.userId) || typeof payload.userId !== 'string' ||
        !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) {
        throw new Error('Invalid session');
    }
    const expiresAt = Math.min(payload.exp, payload.iat + sessionLifetime) * 1000;
    const key = createHash('sha256').update(token).digest('hex');
    if (expiresAt <= Date.now() || revokedSessions.has(key)) throw new Error('Expired session');
    return { userId: payload.userId.toLowerCase(), key, expiresAt };
}

export function revokeSession(token) {
    try {
        const { key, expiresAt } = verifySession(token);
        revokedSessions.set(key, setTimeout(() => revokedSessions.delete(key), Math.max(1, expiresAt - Date.now())).unref());
        return key;
    } catch {
        return null;
    }
}

export const verifyToken = (req, res, next) => {
    const token = req.cookies?.jwt;
    if (!token) return res.status(401).send('You are not authenticated!');
    try {
        req.authSession = verifySession(token);
        req.userId = req.authSession.userId;
    } catch {
        return res.status(403).send('Token is not valid!');
    }
    return next();
};
