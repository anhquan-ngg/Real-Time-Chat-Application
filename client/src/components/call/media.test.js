import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { createMediaController } from './media.js';

const RoomEvent = Object.fromEntries([
  'ParticipantConnected', 'ParticipantDisconnected', 'TrackSubscribed', 'TrackUnsubscribed', 'TrackMuted', 'TrackUnmuted',
  'LocalTrackPublished', 'LocalTrackUnpublished', 'ActiveSpeakersChanged', 'AudioPlaybackStatusChanged', 'Reconnecting', 'Reconnected', 'Disconnected',
].map((event) => [event, event]));
const Track = { Source: { Camera: 'camera', Microphone: 'microphone' } };
const VideoPresets = { h360: { resolution: { height: 360 } } };

function fixture() {
  let view;
  let room;
  let stopCamera = 0;
  class Room extends EventEmitter {
    localParticipant = {
      identity: 'own-device',
      getTrackPublication: () => undefined,
      isMicrophoneEnabled: false,
      isCameraEnabled: false,
      setCameraEnabled: async (value) => {
        this.localParticipant.isCameraEnabled = value;
        return { track: { stop: () => { stopCamera += 1; } } };
      },
      setMicrophoneEnabled: async (value) => { this.localParticipant.isMicrophoneEnabled = value; },
    };
    remoteParticipants = new Map();
    canPlaybackAudio = false;
    constructor(options) {
      super();
      this.options = options;
      room = this;
    }
    async connect(url, token) { this.credentials = [url, token]; }
    async disconnect(shouldStop) { this.stopped = shouldStop; }
    async startAudio() { this.canPlaybackAudio = true; }
  }
  const sdk = { Room, RoomEvent, Track, VideoPresets };
  const media = createMediaController((state) => { view = state; }, async () => sdk);
  return { media, sdk, view: () => view, room: () => room, cameraStops: () => stopCamera };
}

const credentials = { url: 'wss://media.example.test', token: 'placeholder' };

test('does not capture on join; reflects participants, playback permission and reconnect; stops on release', async () => {
  const { media, view, room } = fixture();
  await media.connect('one', credentials);
  assert.equal(view().status, 'connected');
  assert.deepEqual([view().camera, view().mic], [false, false]);
  assert.equal(room().options.videoCaptureDefaults.resolution.height, 360);
  assert.equal(room().options.adaptiveStream, true);
  assert.equal(view().canPlaybackAudio, false);
  await media.playAudio();
  assert.equal(view().canPlaybackAudio, true);
  const video = { track: 'fake video' };
  room().remoteParticipants.set('peer', {
    identity: 'peer', isSpeaking: true,
    getTrackPublication: (source) => source === Track.Source.Camera ? { track: video } : undefined,
  });
  room().emit(RoomEvent.TrackSubscribed);
  assert.equal(view().participants.find((participant) => participant.id === 'peer').video, video);
  room().emit(RoomEvent.Reconnecting);
  assert.equal(view().status, 'reconnecting');
  room().emit(RoomEvent.Reconnected);
  assert.equal(view().status, 'connected');
  await media.toggle('mic');
  assert.equal(view().mic, true);
  media.release();
  assert.equal(view().status, 'idle');
  assert.equal(room().stopped, true);
  assert.equal(room().eventNames().length, 0);
});

test('does not open media after sign-out if the SDK import resolves late', async () => {
  const { sdk, room } = fixture();
  let load;
  const states = [];
  const media = createMediaController((state) => states.push(state.status), () => new Promise((resolve) => { load = resolve; }));
  const connecting = media.connect('one', credentials);
  media.release();
  load(sdk);
  await connecting;
  assert.deepEqual(states, ['idle', 'connecting', 'idle']);
  assert.equal(room(), undefined);
});

test('stops a camera permission request that completed after the call ended', async () => {
  const { media, view, cameraStops } = fixture();
  await media.connect('one', credentials);
  const grantPermission = media.toggle('camera');
  media.release();
  await grantPermission;
  assert.equal(view().status, 'idle');
  assert.equal(cameraStops(), 1);
});
