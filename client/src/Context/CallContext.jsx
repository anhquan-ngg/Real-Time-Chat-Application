import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useSocket } from '@/Context/SocketContext.jsx';
import { apiClient } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n.jsx';
import { useAppStore } from '@/store';
import { createMediaController, emptyMedia } from '@/components/call/media.js';

const CallContext = createContext(null);
const routes = 'api/calls';
const errorLabels = {
  CALLS_DISABLED: 'call.disabled',
  CALLS_PAUSED: 'call.paused',
  INVALID_REQUEST: 'call.unavailable',
  FORBIDDEN: 'call.forbidden',
  NOT_FOUND: 'call.ended',
  USER_OFFLINE: 'call.offline',
  USER_BUSY: 'call.busy',
  DEVICE_IN_USE: 'call.deviceInUse',
  ROOM_FULL: 'call.roomFull',
  CALL_ENDED: 'call.ended',
  CALL_NOT_READY: 'call.notReady',
  MEDIA_UNAVAILABLE: 'call.unavailable',
  RATE_LIMITED: 'call.rateLimited',
};

function labelForError(error) {
  const data = error.response?.data;
  const code = data?.error?.code ?? data?.code ?? data?.error;
  return Object.hasOwn(errorLabels, code) ? errorLabels[code] : 'call.unavailable';
}

// A fresh identifier on reload is intentional: opening or cloning a tab must not share slot ownership.
function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return null;
}

function belongsToConversation(call, kind, id) {
  if (call?.kind !== kind || !id) return false;
  return kind === 'channel' ? call.targetId === id : call.callerId === id || call.peerId === id;
}

function preferLatest(previous, next) {
  if (previous?._id === next?._id && previous?.version > next?.version) return previous;
  return next;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCalls() {
  return useContext(CallContext);
}

// eslint-disable-next-line react/prop-types
export function CallProvider({ children }) {
  const { t } = useI18n();
  const socket = useSocket();
  const userId = useAppStore((state) => state.userInfo?.id);
  const profileReady = useAppStore((state) => state.userInfo?.profileSetup);
  const selectedType = useAppStore((state) => state.selectedChatType);
  const selectedId = useAppStore((state) => state.selectedChatData?._id);
  const selectedKind = selectedType === 'contact' ? 'dm' : selectedType === 'channel' ? 'channel' : null;
  const conversationKey = selectedId && selectedKind ? `${selectedKind}/${selectedId}` : null;
  const [deviceId] = useState(newId);
  const [available, setAvailable] = useState(false);
  const [current, setCurrent] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [media, setMedia] = useState(emptyMedia);
  const [pending, setPending] = useState(null);
  const [minimized, setMinimized] = useState(false);
  const [dismissedId, setDismissedId] = useState(null);
  const [nickname, setNickname] = useState(null);
  const [devicePending, setDevicePending] = useState(null);
  const [mediaController] = useState(() => createMediaController(setMedia));
  const currentRead = useRef(0);
  const conversationRead = useRef(0);
  const mutation = useRef(null);
  const deviceMutation = useRef(null);
  const triedJoin = useRef(null);
  const session = useRef(0);
  const inSession = useRef(null);
  const lastConversation = useRef(null);
  const refreshSelection = useRef(null);
  const callEnded = useRef(null);
  const toastLabel = useRef(t);
  const configured = Boolean(userId && profileReady && deviceId);
  const enabled = configured && available;

  useEffect(() => { toastLabel.current = t; }, [t]);
  useEffect(() => { lastConversation.current = conversationKey; }, [conversationKey]);

  useEffect(() => {
    const generation = ++session.current;
    inSession.current = userId;
    ++currentRead.current;
    ++conversationRead.current;
    setAvailable(false);
    setCurrent(null);
    setConversation(null);
    setPending(null);
    setDevicePending(null);
    setDismissedId(null);
    setMinimized(false);
    setNickname(null);
    mutation.current = null;
    deviceMutation.current = null;
    triedJoin.current = null;
    mediaController.release();
    if (!configured) return;
    const controller = new AbortController();
    apiClient.get(`${routes}/config`, { withCredentials: true, signal: controller.signal })
      .then(({ data }) => {
        if (generation === session.current) setAvailable(data?.enabled === true);
      })
      .catch(() => {});
    return () => {
      session.current = generation + 1;
      inSession.current = null;
      controller.abort();
      mutation.current?.controller.abort();
      mediaController.release();
    };
  }, [userId, configured, mediaController]);

  const requestOptions = useMemo(() => ({ withCredentials: true, params: { deviceId } }), [deviceId]);
  const refreshCurrent = useCallback(async () => {
    if (!enabled) return;
    const serial = ++currentRead.current;
    const generation = session.current;
    try {
      const { data } = await apiClient.get(`${routes}/current`, requestOptions);
      if (serial !== currentRead.current || generation !== session.current || mutation.current) return;
      setCurrent((previous) => preferLatest(previous, data.call ?? null));
    } catch { /* Keep the current call available while the app server reconnects. */ }
  }, [enabled, requestOptions]);

  const refreshConversation = useCallback(async () => {
    if (!enabled || !conversationKey) return;
    const serial = ++conversationRead.current;
    const generation = session.current;
    try {
      const { data } = await apiClient.get(`${routes}/conversation/${conversationKey}`, requestOptions);
      if (serial !== conversationRead.current || generation !== session.current || lastConversation.current !== conversationKey) return;
      setConversation((previous) => preferLatest(previous, data.call ?? null));
    } catch { /* A temporary failure must not hide an already-known channel call. */ }
  }, [enabled, conversationKey, requestOptions]);

  useEffect(() => {
    if (!enabled) return;
    void refreshCurrent();
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void refreshCurrent(); };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [enabled, refreshCurrent]);

  useEffect(() => {
    refreshSelection.current = refreshConversation;
    ++conversationRead.current;
    setConversation(null);
    if (enabled) void refreshConversation();
  }, [enabled, refreshConversation]);

  const [connected, setConnected] = useState(Boolean(socket?.connected));
  useEffect(() => {
    setConnected(Boolean(socket?.connected));
    if (!enabled || !socket) return;
    const sync = (event) => {
      if (event?.reason) callEnded.current = event;
      void refreshCurrent();
      if (!event || event.kind === 'dm' || `${event.kind}/${event.targetId}` === lastConversation.current) void refreshSelection.current?.();
    };
    const onConnect = () => { setConnected(true); sync(); };
    const onDisconnect = () => setConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('call:updated', sync);
    if (socket.connected) sync();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('call:updated', sync);
    };
  }, [enabled, socket, refreshCurrent]);

  const invoke = useCallback(async (action, target, displayName, observeOnly = false) => {
    if (!enabled || mutation.current) return;
    const generation = session.current;
    const controller = new AbortController();
    const callId = target?._id;
    const requestId = newId();
    const command = { controller };
    mutation.current = command;
    ++currentRead.current;
    ++conversationRead.current;
    setPending(action);
    const leaving = ['leave', 'end', 'cancel', 'decline'].includes(action);
    if (leaving && !observeOnly) {
      deviceMutation.current = null;
      setDevicePending(null);
      mediaController.release();
    }
    if (displayName) setNickname({ kind: target.kind, targetId: target.targetId, callId, name: displayName });
    if (!leaving) {
      setMinimized(false);
      setDismissedId(null);
    }
    try {
      const payload = action === 'start'
        ? { kind: target.kind, targetId: target.targetId, deviceId, requestId }
        : { deviceId, requestId };
      const path = action === 'start' ? routes : `${routes}/${callId}/${action}`;
      const { data } = await apiClient.post(path, payload, { withCredentials: true, signal: controller.signal });
      if (generation !== session.current || !inSession.current) return;
      const snapshot = data.call;
      if (!snapshot?._id) throw new Error('Invalid call response');
      const closed = snapshot.state === 'ended' || leaving;
      if (displayName) setNickname({ kind: target.kind, targetId: target.targetId, callId: snapshot._id, name: displayName });
      if (!observeOnly) {
        setCurrent(closed ? null : snapshot);
        if (closed) setDismissedId(snapshot._id);
      }
      if (lastConversation.current === conversationKey && belongsToConversation(snapshot, selectedKind, selectedId)) {
        setConversation(snapshot.state === 'ended' ? null : snapshot);
      }
      if (!closed && data.media) void mediaController.connect(snapshot._id, data.media);
    } catch (error) {
      if (generation !== session.current || controller.signal.aborted) return;
      toast.error(toastLabel.current(labelForError(error)));
    } finally {
      if (mutation.current === command) {
        mutation.current = null;
        setPending(null);
        void refreshCurrent();
        void refreshSelection.current?.();
      }
    }
  }, [enabled, deviceId, mediaController, refreshCurrent, selectedKind, selectedId, conversationKey]);

  const myParticipant = current?.participants?.find((participant) => participant.userId === userId);
  const isMyDevice = Boolean(current && myParticipant?.deviceId === deviceId);
  const isMineOrUnclaimed = !myParticipant?.deviceId || isMyDevice;
  const incoming = current?.kind === 'dm' && current.state === 'ringing' && current.peerId === userId && current._id !== dismissedId;
  const outgoing = current?.kind === 'dm' && current.state === 'ringing' && current.callerId === userId && isMyDevice && current._id !== dismissedId;
  const inActiveCall = current?.state === 'active' && isMyDevice && current._id !== dismissedId;

  useEffect(() => {
    if (current?.state !== 'active' || !isMyDevice || current._id === dismissedId) {
      if (!pending && media.status !== 'idle') {
        deviceMutation.current = null;
        setDevicePending(null);
        mediaController.release();
      }
      return;
    }
    if (!pending && media.status === 'idle' && triedJoin.current !== current._id) {
      triedJoin.current = current._id;
      void invoke('join', current);
    }
  }, [current, isMyDevice, dismissedId, media.status, mediaController, pending, invoke]);

  const previousCurrent = useRef(null);
  useEffect(() => {
    const previous = previousCurrent.current;
    previousCurrent.current = current;
    if (!enabled || !previous || previous._id === dismissedId || previous.state === 'ended') return;
    if (current?._id === previous._id && current.state !== 'ended') return;
    if (previous.callerId !== userId && !previous.participants?.some((p) => p.userId === userId && p.deviceId === deviceId)) return;
    const reason = current?._id === previous._id ? current.reason : callEnded.current?.callId === previous._id ? callEnded.current.reason : undefined;
    const label = reason === 'declined' ? 'call.declined' : reason === 'timeout' || reason === 'no_answer' ? 'call.noAnswer' : 'call.ended';
    toast.info(toastLabel.current(label), { style: { pointerEvents: 'none' } });
  }, [current, dismissedId, enabled, userId, deviceId]);

  const toggleDevice = async (source) => {
    if (deviceMutation.current) return;
    const change = {};
    deviceMutation.current = change;
    setDevicePending(source);
    try { await mediaController.toggle(source); }
    catch {
      if (deviceMutation.current === change) toast.error(toastLabel.current(source === 'mic' ? 'call.micUnavailable' : 'call.cameraUnavailable'));
    } finally {
      if (deviceMutation.current === change) {
        deviceMutation.current = null;
        setDevicePending(null);
      }
    }
  };

  const isNamedCall = nickname?.callId === current?._id;
  const peerName = current?.kind === 'dm' ? current.participants?.find((entry) => entry.userId !== userId)?.name : null;
  const callLabel = current ? (current.label || (isNamedCall ? nickname.name : null) || peerName) : null;
  const existing = [conversation, current].find((call) => call?.state !== 'ended' && belongsToConversation(call, selectedKind, selectedId));
  const ownsOther = Boolean(current && current._id !== existing?._id && current.state !== 'ended');
  const value = {
    enabled, connected, pending, incoming, outgoing, inActiveCall, minimized, current, callLabel, media, devicePending,
    existing, ownsOther, isMyDevice, isMineOrUnclaimed,
    toggleDevice,
    playAudio: async () => {
      try { await mediaController.playAudio(); }
      catch { toast.error(toastLabel.current('call.audioBlocked')); }
    },
    show: () => setMinimized(false),
    minimize: () => setMinimized(true),
    command: (action) => current && invoke(action, current),
    endConversationCall: () => existing && invoke('end', existing, undefined, existing._id !== current?._id),
    openConversationCall: (label) => {
      if (!selectedKind || !selectedId || ownsOther) return;
      if (existing?._id === current?._id && isMyDevice) {
        if (existing.state === 'active' && media.status === 'idle') void invoke('join', existing, label);
        else setMinimized(false);
      } else if (existing?.state === 'ringing') {
        setMinimized(false);
      } else if (existing?.state === 'active') {
        void invoke('join', existing, label);
      } else {
        void invoke('start', { kind: selectedKind, targetId: selectedId }, label);
      }
    },
  };

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
