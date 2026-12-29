import { Paperclip, Send, Smile } from 'lucide-react';
import { useTheme } from 'next-themes';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useSocket } from '@/Context/SocketContext';
import { useAppStore } from '@/store';
import { UPLOAD_FILE_ROUTE } from '@/utils/constants';
import { apiClient } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n.jsx';

const EmojiPicker = lazy(() => import('emoji-picker-react'));
const emojiCategories = [
  ['suggested', 'chat.emojiSuggested'], ['smileys_people', 'chat.emojiSmileys'],
  ['animals_nature', 'chat.emojiAnimals'], ['food_drink', 'chat.emojiFood'],
  ['travel_places', 'chat.emojiTravel'], ['activities', 'chat.emojiActivities'],
  ['objects', 'chat.emojiObjects'], ['symbols', 'chat.emojiSymbols'],
  ['flags', 'chat.emojiFlags'],
];

export default function MessageBar() {
  const emojiRef = useRef(null);
  const emojiTrigger = useRef(null);
  const fileInput = useRef(null);
  const textInput = useRef(null);
  const { resolvedTheme } = useTheme();
  const { t } = useI18n();
  const socket = useSocket();
  const { selectedChatType, selectedChatData, userInfo, setIsUploading, setFileUploadProgress } = useAppStore();
  const [message, setMessage] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);

  useEffect(() => {
    if (!emojiOpen) return;
    const dismiss = (event) => {
      if (!emojiRef.current?.contains(event.target)) setEmojiOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setEmojiOpen(false);
        emojiTrigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [emojiOpen]);

  function emitMessage(payload) {
    if (!socket?.connected) return false;
    const base = { sender: userInfo.id, ...payload };
    if (selectedChatType === 'contact') {
      socket.emit('sendMessage', { ...base, recipient: selectedChatData._id });
    } else if (selectedChatType === 'channel') {
      socket.emit('send-channel-message', { ...base, channelId: selectedChatData._id });
    } else {
      return false;
    }
    return true;
  }

  function send(event) {
    event.preventDefault();
    if (!message.trim()) return;
    if (!emitMessage({ messageType: 'text', content: message })) {
      toast.error(t('chat.disconnected'));
      return;
    }
    setMessage('');
  }

  async function attach(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!socket?.connected) {
      toast.error(t('chat.disconnected'));
      return;
    }
    setFileUploadProgress(0);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await apiClient.post(UPLOAD_FILE_ROUTE, formData, {
        withCredentials: true,
        onUploadProgress: ({ loaded, total }) => {
          if (total) setFileUploadProgress(Math.round(100 * loaded / total));
        },
      });
      if (!data?.filePath) {
        toast.error(t('chat.uploadError'));
      } else if (!emitMessage({ messageType: 'file', fileUrl: data.filePath })) {
        toast.error(t('chat.disconnected'));
      }
    } catch {
      toast.error(t('chat.uploadError'));
    } finally {
      setIsUploading(false);
      setFileUploadProgress(0);
    }
  }

  return (
    <footer className="zen-safe-bottom relative z-10 shrink-0 border-t bg-card px-3 pt-2 sm:px-5 md:px-7">
      <form onSubmit={send} className="mx-auto flex max-w-4xl items-center gap-1 sm:gap-2" aria-label={t('chat.compose')}>
        <button type="button" className="zen-icon" onClick={() => fileInput.current?.click()} aria-label={t('chat.attach')} title={t('chat.attach')}>
          <Paperclip size={19} aria-hidden="true" />
        </button>
        <input type="file" className="hidden" ref={fileInput} onChange={attach} />
        <input
          ref={textInput}
          className="min-h-11 min-w-0 flex-1 rounded-full border border-input bg-background px-3 text-base placeholder:text-muted-foreground sm:px-4"
          aria-label={t('chat.compose')}
          placeholder={t('chat.compose')}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div ref={emojiRef} className="flex shrink-0">
          <button ref={emojiTrigger} type="button" className="zen-icon" onClick={() => setEmojiOpen((open) => !open)} aria-label={t('chat.emoji')} aria-expanded={emojiOpen} title={t('chat.emoji')}>
            <Smile size={20} aria-hidden="true" />
          </button>
          {emojiOpen && (
            <div className="absolute bottom-full right-3 mb-2 w-[calc(100%_-_1.5rem)] max-w-[21rem] sm:right-5">
              <Suspense fallback={<p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{t('common.loading')}</p>}>
                <EmojiPicker
                  theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
                  width="100%"
                  height="min(24rem, max(8rem, calc(var(--app-viewport, 100dvh) - 9rem)))"
                  emojiStyle="native"
                  categories={emojiCategories.map(([category, key]) => ({ category, name: t(key) }))}
                  searchPlaceholder={t('chat.emojiSearch')}
                  autoFocusSearch={false}
                  previewConfig={{ showPreview: false }}
                  onEmojiClick={({ emoji }) => {
                    setMessage((draft) => draft + emoji);
                    setEmojiOpen(false);
                    textInput.current?.focus();
                  }}
                />
              </Suspense>
            </div>
          )}
        </div>
        <button type="submit" className="zen-pill size-11 shrink-0 px-0" disabled={!message.trim()} aria-label={t('chat.send')} title={t('chat.send')}>
          <Send size={18} aria-hidden="true" />
        </button>
      </form>
    </footer>
  );
}
