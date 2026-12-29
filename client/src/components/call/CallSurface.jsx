import { useEffect, useRef, useState } from 'react';
import { AudioLines, LoaderCircle, Mic, MicOff, Phone, PhoneOff, UserRound, Video, VideoOff } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useCalls } from '@/Context/CallContext.jsx';
import { useI18n } from '@/lib/i18n.jsx';

const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50';
const danger = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground hover:opacity-85 disabled:opacity-50';

// eslint-disable-next-line react/prop-types
function MediaTrack({ track, videoLabel }) {
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !track) return;
    // eslint-disable-next-line react/prop-types -- LiveKit SDK track
    track.attach(element);
    // eslint-disable-next-line react/prop-types -- LiveKit SDK track
    return () => { track.detach(element); };
  }, [track]);
  return videoLabel
    ? <video ref={ref} autoPlay playsInline muted aria-label={videoLabel} className="absolute inset-0 size-full object-cover" />
    : <audio ref={ref} autoPlay />;
}

// eslint-disable-next-line react/prop-types
function TimeRemaining({ endsAt }) {
  const { t, language } = useI18n();
  const deadline = new Date(endsAt).getTime();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  if (!Number.isFinite(deadline)) return null;
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const number = new Intl.NumberFormat(language, { minimumIntegerDigits: 2 });
  const time = `${number.format(Math.floor(remaining / 60))}:${number.format(remaining % 60)}`;
  return (
    <div className="text-xs text-muted-foreground">
      <p className="tabular-nums">{t('call.timeLeft', { time })}</p>
      {remaining <= 120 && <p role="status" className="mt-1 font-medium text-foreground">{t('call.endingSoon')}</p>}
    </div>
  );
}

// Names come from authorized app snapshots, not from LiveKit.
// eslint-disable-next-line react/prop-types
function ParticipantGrid({ tracks, members }) {
  const { t } = useI18n();
  const names = new Map(Array.from(members, (member) => [member.mediaIdentity, member.name]));
  const entries = Array.from(tracks);
  return (
    <ul aria-label={t('call.participants')} className={`grid min-w-0 gap-2 ${entries.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} ${entries.length > 4 ? 'sm:grid-cols-3' : ''}`}>
      {entries.map(({ id, local, speaking, video, micMuted }) => {
        const name = names.get(id);
        const label = local ? t('call.you') : name || t('call.participant');
        return (
          <li key={id || 'local'} className={`relative aspect-video min-w-0 overflow-hidden rounded-2xl border bg-muted ${speaking ? 'border-link ring-1 ring-link' : 'border-border'}`}>
            {video ? <MediaTrack track={video} videoLabel={label} /> : (
              <div className="absolute inset-0 grid place-items-center">
                <span className="grid size-10 place-items-center rounded-full bg-selection text-sm font-semibold uppercase text-link sm:size-14 sm:text-lg" aria-hidden="true">
                  {name ? Array.from(name)[0] : <UserRound size={19} />}
                </span>
                <span className="sr-only">{t('call.cameraMuted')}</span>
              </div>
            )}
            <div className={`absolute inset-x-0 bottom-0 flex min-w-0 items-center gap-2 border-t border-border/50 px-2 py-1 text-xs font-semibold sm:px-3 sm:py-2 ${video ? 'bg-black/70 text-white' : 'bg-card text-foreground'}`}>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {speaking && <span title={t('call.speaking')}><AudioLines size={14} aria-hidden="true" /><span className="sr-only">{t('call.speaking')}</span></span>}
              {micMuted && <span title={t('call.micMuted')}><MicOff size={14} aria-hidden="true" /><span className="sr-only">{t('call.micMuted')}</span></span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// eslint-disable-next-line react/prop-types
export function ConversationCallButton({ title }) {
  const calls = useCalls();
  const { t } = useI18n();
  if (!calls?.enabled) return null;
  const { existing, current, ownsOther, isMyDevice, isMineOrUnclaimed, connected, pending, openConversationCall, endConversationCall } = calls;
  const ownsThis = isMyDevice && existing?._id === current?._id;
  const active = Boolean(existing && existing.state === 'active');
  const full = active && existing.kind === 'channel' && existing.participantCount >= 8 && !ownsThis;
  const blocked = ownsOther || (existing?.kind === 'dm' && !isMineOrUnclaimed) || full;
  const label = t(blocked ? (full ? 'call.roomFull' : ownsOther ? 'call.busy' : 'call.deviceInUse') : existing ? (isMyDevice || existing.state === 'ringing' ? 'call.show' : 'call.join') : 'call.start');
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={active ? 'zen-icon bg-selection text-link sm:h-11 sm:w-auto sm:gap-2 sm:px-3' : 'zen-icon'}
        aria-label={label}
        title={label}
        disabled={(!connected && !ownsThis) || Boolean(pending) || blocked}
        onClick={() => openConversationCall(title)}
      >
        <Video size={19} aria-hidden="true" />
        {active && existing.kind === 'channel' && (
          <span className="hidden max-w-40 truncate text-xs font-semibold sm:inline">
            {t('call.channelActive', { count: existing.participantCount })}
          </span>
        )}
      </button>
      {active && existing.kind === 'channel' && existing.canEnd && !ownsThis && (
        <Dialog>
          <DialogTrigger type="button" className="zen-icon text-destructive" aria-label={t('call.end')} disabled={Boolean(pending)}><PhoneOff size={17} aria-hidden="true" /></DialogTrigger>
          <DialogContent>
            <DialogTitle className="pr-10">{t('call.confirmEnd')}</DialogTitle>
            <DialogDescription>{t('call.confirmEndDescription')}</DialogDescription>
            <div className="flex flex-wrap justify-end gap-2">
              <DialogClose type="button" className={secondary}>{t('common.cancel')}</DialogClose>
              <DialogClose type="button" className={danger} onClick={() => void endConversationCall()}>{t('call.end')}</DialogClose>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default function CallSurface() {
  const calls = useCalls();
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(null);
  const opener = useRef(null);
  const resume = useRef(null);
  if (!calls?.enabled) return null;
  const { incoming, outgoing, inActiveCall, current, callLabel, media, minimized, pending, devicePending,
    command, show, minimize, toggleDevice, playAudio } = calls;
  const name = callLabel || t('call.participant');
  const ringing = incoming || outgoing;
  const visible = incoming || ((outgoing || inActiveCall) && !minimized);
  const buttonDisabled = Boolean(pending);
  const activeMedia = media.status === 'connected';
  const videoName = t(media.camera ? 'call.cameraOff' : 'call.cameraOn');
  const micName = t(media.mic ? 'call.mute' : 'call.unmute');
  const title = t(incoming ? 'call.incoming' : outgoing ? 'call.outgoing' : 'call.active');
  const statusKey = media.status === 'disconnected' || (media.status === 'idle' && !pending) ? 'call.disconnected'
    : media.status === 'reconnecting' ? 'call.reconnecting'
      : media.status === 'connected' ? 'call.connected' : 'call.connecting';
  const statusLabel = incoming ? t('call.invited', { name }) : outgoing ? t('call.waiting', { name }) : t(statusKey);
  const confirmingEnd = Boolean(inActiveCall && confirm === current?._id);
  const showAudioControl = inActiveCall && !media.canPlaybackAudio;

  function onOpenChange(open) {
    if (open) return;
    if (confirmingEnd) setConfirm(null);
    else if (!incoming) minimize();
    else if (!pending) void command('decline');
  }

  return (
    <>
      <div aria-hidden="true" className="hidden">
        {media.participants.map(({ id, audio }) => audio && <MediaTrack key={id} track={audio} />)}
      </div>
      {(outgoing || inActiveCall) && minimized && (
        <div className="fixed inset-x-0 top-[max(.75rem,env(safe-area-inset-top))] z-40 mx-auto w-fit max-w-[calc(100%_-_2rem)] px-1">
          <button ref={resume} type="button" className="zen-pill border border-border shadow-sm" onClick={show}>
            <Video size={17} aria-hidden="true" />
            <span className="truncate">{t('call.show')}{callLabel ? ` · ${callLabel}` : ''}</span>
          </button>
        </div>
      )}
      <Dialog open={Boolean(visible)} onOpenChange={onOpenChange}>
        <DialogContent
          className={ringing ? 'gap-5' : 'w-[calc(100%_-_1rem)] max-w-4xl gap-4 p-4 sm:p-6'}
          onPointerDownOutside={(event) => { if (incoming) event.preventDefault(); }}
          onCloseAutoFocus={(event) => {
            const element = resume.current || (opener.current?.isConnected ? opener.current : null);
            if (element) { event.preventDefault(); element.focus({ preventScroll: true }); }
          }}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            const heading = event.currentTarget?.querySelector('[data-call-title]');
            if (heading) { event.preventDefault(); heading.focus({ preventScroll: true }); }
          }}
        >
          <div className="flex min-w-0 items-center gap-3 pr-10">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-selection text-link"><Video size={21} aria-hidden="true" /></span>
            <div className="min-w-0">
              <DialogTitle data-call-title tabIndex={-1} className="rounded leading-snug">{title}</DialogTitle>
              {!ringing && callLabel && <p className="mt-0.5 truncate text-sm font-medium">{callLabel}</p>}
              <DialogDescription role="status" className="mt-1">{statusLabel}</DialogDescription>
            </div>
          </div>
          {ringing ? (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={buttonDisabled} onClick={() => void command(incoming ? 'decline' : 'cancel')}>
                <PhoneOff size={17} aria-hidden="true" />{t(incoming ? 'call.decline' : 'call.cancel')}
              </button>
              {incoming && <button type="button" className="zen-pill" disabled={buttonDisabled} onClick={() => void command('accept')}><Phone size={17} aria-hidden="true" />{t('call.accept')}</button>}
            </div>
          ) : (
            <>
              {current?.endsAt && <TimeRemaining endsAt={current.endsAt} />}
              {activeMedia && !media.mic && !media.camera && <p className="text-xs text-muted-foreground">{t('call.devicesOff')}</p>}
              {media.participants.length > 0 ? <ParticipantGrid tracks={media.participants} members={current?.participants ?? []} /> : (
                <div className="grid min-h-36 place-items-center rounded-2xl border bg-muted" aria-hidden="true">
                  {media.status === 'connecting' || pending ? <LoaderCircle className="animate-spin text-link" size={24} /> : <VideoOff className="text-muted-foreground" size={24} />}
                </div>
              )}
              {showAudioControl && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-selection px-3 py-2 text-sm">
                  <p className="flex-1">{t('call.audioBlocked')}</p>
                  <button type="button" className={secondary} onClick={() => void playAudio()}>{t('call.playAudio')}</button>
                </div>
              )}
              {confirmingEnd ? (
                <div className="rounded-xl border bg-muted p-3">
                  <p className="font-semibold">{t('call.confirmEnd')}</p>
                  <p className="text-sm text-muted-foreground">{t('call.confirmEndDescription')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={secondary} disabled={buttonDisabled} onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
                    <button type="button" className={danger} disabled={buttonDisabled} onClick={() => { setConfirm(null); void command('end'); }}>{t('call.end')}</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={`zen-icon border ${media.mic ? 'bg-selection text-link' : 'bg-card'}`} aria-label={micName} title={micName} disabled={!activeMedia || Boolean(devicePending) || buttonDisabled} onClick={() => void toggleDevice('mic')}>
                    {media.mic ? <Mic size={19} aria-hidden="true" /> : <MicOff size={19} aria-hidden="true" />}
                  </button>
                  <button type="button" className={`zen-icon border ${media.camera ? 'bg-selection text-link' : 'bg-card'}`} aria-label={videoName} title={videoName} disabled={!activeMedia || Boolean(devicePending) || buttonDisabled} onClick={() => void toggleDevice('camera')}>
                    {media.camera ? <Video size={19} aria-hidden="true" /> : <VideoOff size={19} aria-hidden="true" />}
                  </button>
                  {(media.status === 'disconnected' || media.status === 'idle') && !pending && (
                    <button type="button" className={secondary} onClick={() => void command('join')}>{t('call.resume')}</button>
                  )}
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {current?.kind === 'channel' && current.canEnd && (
                      <button type="button" className={secondary} disabled={buttonDisabled} onClick={() => setConfirm(current._id)}>{t('call.end')}</button>
                    )}
                    <button type="button" className={danger} disabled={buttonDisabled} onClick={() => void command(current?.kind === 'dm' ? 'end' : 'leave')}>
                      <PhoneOff size={17} aria-hidden="true" />{t(current?.kind === 'dm' ? 'call.end' : 'call.leave')}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
