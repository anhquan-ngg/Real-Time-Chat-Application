import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, LoaderCircle, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import PersonAvatar from '../../contacts-container/components/person-avatar.jsx';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { apiClient } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n.jsx';
import { useAppStore } from '@/store';
import { GET_ALL_MESSAGES_ROUTE, GET_CHANNEL_MESSAGES_ROUTE, HOST } from '@/utils/constants';

const pageSize = 50;
const isImage = (path) => /\.(jpe?g|png|gif|bmp|tiff?|webp|svg|ico|heic|heif)$/i.test(path);
const filename = (path) => path.split('/').pop();

export default function MessageContainer() {
  const { t, locale } = useI18n();
  const { selectedChatType, selectedChatData, selectedChatMessages, userInfo, setIsDownloading, setFileDownloadProgress } = useAppStore();
  const chatId = selectedChatData._id;
  const channel = selectedChatType === 'channel';
  const pane = useRef(null);
  const request = useRef(null);
  const nextPage = useRef(1);
  const pinToEnd = useRef(true);
  const restoreAnchor = useRef(null);
  const imageTrigger = useRef(null);
  const [image, setImage] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loadedFirstPage, setLoadedFirstPage] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long' }), [locale]);
  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale, { timeStyle: 'short' }), [locale]);

  const loadPage = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const page = nextPage.current;
    const suffix = `?page=${page}&limit=${pageSize}`;
    const config = { withCredentials: true, signal: controller.signal };
    setLoading(true);
    setError(false);
    try {
      const { data } = channel
        ? await apiClient.get(`${GET_CHANNEL_MESSAGES_ROUTE}/${chatId}${suffix}`, config)
        : await apiClient.post(`${GET_ALL_MESSAGES_ROUTE}${suffix}`, { id: chatId }, config);
      const store = useAppStore.getState();
      if (controller.signal.aborted || store.selectedChatData?._id !== chatId) return;
      const messages = data.messages;
      if (page > 1 && pane.current) {
        const list = pane.current;
        const viewTop = list.getBoundingClientRect().top;
        const anchor = Array.from(list.querySelectorAll('[data-message]')).find((row) => row.getBoundingClientRect().bottom > viewTop);
        restoreAnchor.current = { anchor, top: anchor?.getBoundingClientRect().top, height: list.scrollHeight };
      }
      const byId = new Map([...messages, ...store.selectedChatMessages].map((message) => [message._id, message]));
      store.setSelectedChatMessages([...byId.values()]);
      nextPage.current += 1;
      setHasMore(messages.length === pageSize);
      setLoadedFirstPage(true);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
        setHistoryRevision((value) => value + 1);
      }
    }
  }, [channel, chatId]);

  useEffect(() => {
    loadPage();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [loadPage]);

  useLayoutEffect(() => {
    const list = pane.current;
    if (!list) return;
    if (restoreAnchor.current) {
      const { anchor, top, height } = restoreAnchor.current;
      list.scrollTop += anchor?.isConnected ? anchor.getBoundingClientRect().top - top : list.scrollHeight - height;
      restoreAnchor.current = null;
    } else if (pinToEnd.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [selectedChatMessages, historyRevision, locale]);

  function handleScroll({ currentTarget }) {
    const { scrollTop, scrollHeight, clientHeight } = currentTarget;
    pinToEnd.current = scrollHeight - clientHeight - scrollTop < 40;
    if (scrollTop < 24 && loadedFirstPage && hasMore && !loading && !error && !pinToEnd.current) loadPage();
  }

  async function downloadFile(path) {
    setIsDownloading(true);
    setFileDownloadProgress(0);
    try {
      const response = await apiClient.get(`${HOST}/${path}`, {
        responseType: 'blob',
        onDownloadProgress: ({ loaded, total }) => {
          if (total) setFileDownloadProgress(Math.round(loaded * 100 / total));
        },
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename(path);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t('chat.downloadError'));
    } finally {
      setIsDownloading(false);
      setFileDownloadProgress(0);
    }
  }

  let previousDay;
  return (
    <>
      <div ref={pane} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]">
        <div className="mx-auto max-w-4xl space-y-3 px-3 py-4 sm:px-6 sm:py-6 md:px-8">
          {loading && (
            <div role="status" className="flex justify-center gap-2 py-2 text-sm text-muted-foreground">
              <LoaderCircle size={18} className="animate-spin text-link" aria-hidden="true" />
              {t(loadedFirstPage ? 'chat.loadingOlder' : 'common.loading')}
            </div>
          )}
          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm text-destructive">
              <span>{t('chat.loadError')}</span>
              <button type="button" className="min-h-11 px-2 font-medium text-link underline" onClick={loadPage}>{t('common.retry')}</button>
            </div>
          )}
          {!loading && !error && selectedChatMessages.length === 0 && (
            <div className="grid justify-items-center py-16 text-center">
              <span className="mb-3 grid size-12 place-items-center rounded-full bg-selection text-link"><MessageCircle size={21} aria-hidden="true" /></span>
              <p className="font-semibold">{t('chat.noMessages')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('chat.noMessagesHint')}</p>
            </div>
          )}
          {selectedChatMessages.map((message) => {
            const sender = message.sender;
            const own = (typeof sender === 'object' ? sender?._id : sender) === userInfo.id;
            const senderName = [sender?.firstName, sender?.lastName].filter(Boolean).join(' ') || sender?.email;
            const date = new Date(message.timestamp);
            const validDate = Number.isFinite(date.getTime());
            const day = validDate ? date.toDateString() : undefined;
            const showDay = validDate && previousDay !== day;
            previousDay = day;
            const file = message.messageType === 'file' && message.fileUrl;
            const name = file ? filename(file) : undefined;
            const bubble = own ? 'rounded-br-md bg-bubble-own' : 'rounded-bl-md border bg-bubble-other';
            return (
              <div key={message._id} data-message>
                {showDay && <div className="my-5 flex items-center gap-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"><time dateTime={date.toISOString()}>{dateFormat.format(date)}</time></div>}
                <div className={`flex items-end gap-2 ${own ? 'justify-end' : ''}`}>
                  {channel && !own && <PersonAvatar person={sender ?? {}} className="size-8 border" />}
                  <div className={`flex max-w-[85%] flex-col gap-1 sm:max-w-[72%] ${own ? 'items-end' : 'items-start'}`}>
                    {channel && !own && senderName && <p className="max-w-full truncate px-1 text-xs font-medium text-muted-foreground">{senderName}</p>}
                    {file ? (
                      <div className={`max-w-full rounded-[1.3rem] p-2 ${bubble}`}>
                        {isImage(file) ? (
                          <button type="button" className="block max-w-full overflow-hidden rounded-xl" aria-label={t('chat.preview', { name })} onClick={(event) => { imageTrigger.current = event.currentTarget; setImage(file); }}>
                            <img src={`${HOST}/${file}`} alt={name} width="280" height="190" className="max-h-52 w-full max-w-[17.5rem] object-contain" onLoad={() => { if (pinToEnd.current && pane.current) pane.current.scrollTop = pane.current.scrollHeight; }} />
                          </button>
                        ) : (
                          <button type="button" onClick={() => downloadFile(file)} aria-label={t('chat.download', { name })} className="flex min-h-11 max-w-full items-center gap-2 rounded-xl px-1 text-left text-sm hover:text-link">
                            <FileText size={18} className="shrink-0" aria-hidden="true" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                            <Download size={17} className="shrink-0" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className={`max-w-full whitespace-pre-wrap rounded-[1.3rem] px-4 py-2.5 text-[.9375rem] leading-relaxed [overflow-wrap:anywhere] ${bubble}`}>{message.content}</p>
                    )}
                    {validDate && <time dateTime={date.toISOString()} className="px-1 text-xs tabular-nums text-muted-foreground">{timeFormat.format(date)}</time>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Dialog open={Boolean(image)} onOpenChange={(open) => { if (!open) setImage(null); }}>
        <DialogContent aria-describedby={undefined} className="max-w-3xl" onCloseAutoFocus={(event) => { event.preventDefault(); imageTrigger.current?.focus(); }}>
          <DialogTitle className="pr-10">{t('chat.imagePreview')}</DialogTitle>
          {image && <>
            <img src={`${HOST}/${image}`} alt={filename(image)} className="max-h-[65dvh] w-full rounded-2xl bg-muted object-contain" />
            <button type="button" className="zen-icon justify-self-end" aria-label={t('chat.download', { name: filename(image) })} onClick={() => downloadFile(image)}><Download size={19} aria-hidden="true" /></button>
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}
