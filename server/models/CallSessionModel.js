import mongoose from 'mongoose';

const participant = new mongoose.Schema({
    userId: { type: String, required: true },
    deviceId: String,
    sessionKey: String,
    identity: String,
    name: String,
    deadline: Date,
    connected: { type: Boolean, default: false },
}, { _id: false });

const eviction = new mongoose.Schema({ identity: String, until: Date }, { _id: false });

const callSchema = new mongoose.Schema({
    kind: { type: String, enum: ['dm', 'channel'], required: true },
    targetId: { type: String, required: true },
    key: { type: String, required: true },
    live: { type: Boolean, default: true },
    callerId: { type: String, required: true },
    peerId: String,
    requestId: { type: String, required: true },
    roomName: { type: String, required: true, unique: true },
    providerStatus: { type: String, enum: ['pending', 'ready', 'closed'], default: 'pending' },
    state: { type: String, enum: ['ringing', 'active', 'ended'], required: true },
    version: { type: Number, default: 1 },
    label: String,
    participants: [participant],
    evictions: [eviction],
    provisionBy: Date,
    ringUntil: Date,
    endsAt: Date,
    emptyUntil: Date,
    endedAt: Date,
    purgeAt: Date,
    reason: String,
}, { timestamps: true });

// These indexes must be initialized before calls are accepted.
callSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { live: true } });
callSchema.index({ callerId: 1, requestId: 1 }, { unique: true });
callSchema.index({ live: 1, providerStatus: 1 });
callSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

const claimSchema = new mongoose.Schema({
    _id: { type: String, required: true }, // One global reservation per user.
    callId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
});

export const CallSession = mongoose.model('CallSession', callSchema);
export const CallClaim = mongoose.model('CallClaim', claimSchema);
