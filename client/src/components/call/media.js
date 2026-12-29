const emptyMedia = { status: 'idle', participants: [], mic: false, camera: false, canPlaybackAudio: true };
export { emptyMedia };

export function createMediaController(publish, loadSdk = () => import('livekit-client')) {
  let active = null;

  function release() {
    const previous = active;
    active = null;
    previous?.dispose?.();
    publish(emptyMedia);
  }

  async function connect(callId, credentials) {
    if (!credentials?.url || !credentials?.token) return;
    if (active?.callId === callId) return;
    release();
    const session = { callId, room: null };
    active = session;
    publish({ ...emptyMedia, callId, status: 'connecting' });
    let room;
    try {
      const { Room, RoomEvent, Track, VideoPresets } = await loadSdk();
      if (active !== session) return;
      room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: VideoPresets.h360.resolution },
      });
      session.room = room;
      session.status = 'connecting';

      function snapshot() {
        if (active !== session) return;
        const trackFor = (participant, source) => {
          const publication = participant.getTrackPublication(source);
          return publication && !publication.isMuted ? publication.track : undefined;
        };
        const participants = [room.localParticipant, ...room.remoteParticipants.values()].map((participant) => {
          const local = participant === room.localParticipant;
          const audio = trackFor(participant, Track.Source.Microphone);
          return {
            id: participant.identity,
            local,
            speaking: participant.isSpeaking,
            video: trackFor(participant, Track.Source.Camera),
            audio: local ? undefined : audio,
            micMuted: !audio,
          };
        });
        publish({
          callId,
          status: session.status,
          participants,
          mic: room.localParticipant.isMicrophoneEnabled,
          camera: room.localParticipant.isCameraEnabled,
          canPlaybackAudio: room.canPlaybackAudio,
        });
      }

      session.snapshot = snapshot;
      const refreshEvents = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
        RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
        RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged,
        RoomEvent.AudioPlaybackStatusChanged];
      const reconnecting = () => { session.status = 'reconnecting'; snapshot(); };
      const connected = () => { session.status = 'connected'; snapshot(); };
      const disconnected = () => {
        if (active !== session) return;
        release();
        publish({ ...emptyMedia, callId, status: 'disconnected' });
      };
      const subscriptions = [
        ...refreshEvents.filter(Boolean).map((event) => [event, snapshot]),
        [RoomEvent.Reconnecting, reconnecting],
        [RoomEvent.Reconnected, connected],
        [RoomEvent.Disconnected, disconnected],
      ];
      for (const [event, handler] of subscriptions) room.on(event, handler);
      session.dispose = () => {
        for (const [event, handler] of subscriptions) room.off(event, handler);
        void room.disconnect(true).catch(() => {});
      };
      await room.connect(credentials.url, credentials.token);
      if (active === session) connected();
    } catch {
      if (active === session) {
        release();
        publish({ ...emptyMedia, callId, status: 'disconnected' });
      }
    }
  }

  async function toggle(source) {
    const session = active;
    if (!session?.room || session.status !== 'connected') return;
    const local = session.room.localParticipant;
    const publication = source === 'mic'
      ? await local.setMicrophoneEnabled(!local.isMicrophoneEnabled)
      : await local.setCameraEnabled(!local.isCameraEnabled);
    if (active !== session) publication?.track?.stop();
    else session.snapshot();
  }

  async function playAudio() {
    const session = active;
    if (session?.room) {
      await session.room.startAudio();
      if (active === session) session.snapshot();
    }
  }

  return { connect, release, toggle, playAudio };
}
