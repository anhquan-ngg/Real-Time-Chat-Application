import { ArrowLeft, Hash, X } from 'lucide-react';
import { useAppStore } from '@/store';
import { useI18n } from '@/lib/i18n.jsx';
import { ConversationCallButton } from '@/components/call/CallSurface.jsx';
import PersonAvatar from '../../contacts-container/components/person-avatar.jsx';
import ProfileInfo from '../../contacts-container/components/profile-info';

export default function ChatHeader() {
  const { closeChat, selectedChatData: chat, selectedChatType } = useAppStore();
  const { t } = useI18n();
  const isChannel = selectedChatType === 'channel';
  const title = isChannel ? chat.name : [chat.firstName, chat.lastName].filter(Boolean).join(' ') || chat.email;

  return (
    <header className="flex shrink-0 items-center gap-2 border-b bg-card px-3 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] sm:gap-3 sm:px-5 md:px-7">
      <button type="button" className="zen-icon md:hidden" onClick={closeChat} aria-label={t('chat.back')}>
        <ArrowLeft size={20} aria-hidden="true" />
      </button>
      {isChannel ? (
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-selection text-link">
          <Hash size={19} aria-hidden="true" />
        </span>
      ) : (
        <PersonAvatar person={chat} className="size-11 border" />
      )}
      <div className="min-w-0 flex-1">
        <h1 id="conversation-title" tabIndex={-1} className="truncate rounded text-base font-semibold tracking-tight sm:text-lg">{title}</h1>
        <p className="truncate text-xs text-muted-foreground">{t(isChannel ? 'chat.channel' : 'chat.direct')}</p>
      </div>
      <ConversationCallButton title={title} />
      <div className="md:hidden"><ProfileInfo /></div>
      <button type="button" className="zen-icon hidden md:inline-flex" onClick={closeChat} aria-label={t('chat.close')} title={t('chat.close')}>
        <X size={19} aria-hidden="true" />
      </button>
    </header>
  );
}
