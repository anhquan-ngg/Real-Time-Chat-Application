import { MessageCircle, MessagesSquare } from 'lucide-react';
import { useI18n } from '@/lib/i18n.jsx';

export default function EmptyChatContainer() {
  const { t } = useI18n();
  return (
    <section className="grid w-full place-items-center overflow-y-auto px-8 py-10">
      <div className="w-full max-w-sm text-center">
        <div className="relative mx-auto mb-8 grid size-40 place-items-center rounded-full border border-border sm:size-48" aria-hidden="true">
          <span className="absolute inset-4 rounded-full border border-border" />
          <span className="relative grid size-20 place-items-center rounded-[1.75rem] border bg-card text-link shadow-sm">
            <MessagesSquare strokeWidth={1.4} size={34} />
          </span>
          <span className="absolute -right-1 bottom-6 grid size-10 place-items-center rounded-full bg-selection text-link">
            <MessageCircle size={19} strokeWidth={1.5} />
          </span>
        </div>
        <p className="zen-eyebrow">{t('chat.emptyEyebrow')}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight xl:text-4xl">{t('chat.emptyTitle')}</h1>
        <p className="mx-auto mt-3 max-w-xs text-pretty text-sm leading-relaxed text-muted-foreground">{t('chat.emptyDescription')}</p>
      </div>
    </section>
  );
}
