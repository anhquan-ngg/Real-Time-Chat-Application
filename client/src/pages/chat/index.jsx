import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store';
import { useI18n } from '@/lib/i18n.jsx';
import ContactsContainer from './components/contacts-container';
import EmptyChatContainer from './components/empty-chat-container';
import ChatContainer from './components/chat-container';

export default function Chat() {
  const { userInfo, selectedChatData, isUploading, isDownloading, fileUploadProgress, fileDownloadProgress } = useAppStore();
  const { t } = useI18n();
  const navigate = useNavigate();
  const needsProfile = !userInfo.profileSetup;

  useEffect(() => {
    if (needsProfile) {
      toast(t('chat.profileRequired'));
      navigate('/profile');
    }
  }, [needsProfile, navigate, t]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const root = document.documentElement;
      if (window.innerWidth < 768 && viewport.scale === 1) {
        root.style.setProperty('--app-viewport', `${viewport.height}px`);
      } else {
        root.style.removeProperty('--app-viewport');
      }
    };
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      document.documentElement.style.removeProperty('--app-viewport');
    };
  }, []);

  const hasChat = Boolean(selectedChatData?._id);
  useEffect(() => {
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    const nextHeading = hasChat ? 'conversation-title' : 'chat-list-title';
    const frame = requestAnimationFrame(() => document.getElementById(nextHeading)?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [hasChat]);

  const progress = isUploading ? fileUploadProgress : fileDownloadProgress;
  const label = t(isUploading ? 'chat.uploading' : 'chat.downloading');

  if (needsProfile) return null;

  return (
    <div className="zen-panel-height flex overflow-hidden bg-background">
      <aside className={`${hasChat ? 'hidden md:flex' : 'flex'} min-h-0 w-full shrink-0 md:w-80 md:border-r lg:w-[22rem]`}>
        <ContactsContainer />
      </aside>
      <main className={`${hasChat ? 'flex' : 'hidden md:flex'} min-h-0 min-w-0 flex-1`}>
        {hasChat ? <ChatContainer /> : <EmptyChatContainer />}
      </main>
      {(isUploading || isDownloading) && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-scrim/30 px-5 backdrop-blur-[2px]">
          <div role="status" className="w-full max-w-xs rounded-3xl border bg-card p-6 text-center shadow-lg">
            <LoaderCircle className="mx-auto mb-3 size-5 animate-spin text-link" aria-hidden="true" />
            <div className="mb-3 font-semibold">{label}</div>
            {Number.isFinite(progress) && (
              <progress max={100} value={progress} aria-label={label} className="h-2 w-full accent-link" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
