import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Hash, MessageCircle, Plus, Search, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import ContactList from "@/components/ui/contact-list.jsx";
import { apiClient } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n.jsx";
import { useAppStore } from "@/store";
import { GET_DM_CONTACTS_ROUTES, GET_USER_CHANNELS_ROUTE } from "@/utils/constants";
import CreateChannel from "./components/create-channel";
import NewDM from "./components/new-dm";
import PersonAvatar from "./components/person-avatar.jsx";
import ProfileInfo from "./components/profile-info";

const initialStatus = { contacts: "loading", channels: "loading" };

export default function ContactsContainer() {
    const { t } = useI18n();
    const { directMessagesContacts, setDirectMessagesContacts, channels, setChannels } = useAppStore();
    const [status, setStatus] = useState(initialStatus);
    const [attempt, setAttempt] = useState(0);
    const [action, setAction] = useState(null);
    const opener = useRef(null);

    useEffect(() => {
        const controller = new AbortController();
        const load = async (route, key, setList) => {
            try {
                const { data } = await apiClient.get(route, { withCredentials: true, signal: controller.signal });
                if (controller.signal.aborted) return;
                if (!Array.isArray(data[key])) throw new Error("Invalid list");
                setList(data[key]);
                setStatus((value) => ({ ...value, [key]: "ready" }));
            } catch {
                if (!controller.signal.aborted) setStatus((value) => ({ ...value, [key]: "error" }));
            }
        };
        void load(GET_DM_CONTACTS_ROUTES, "contacts", setDirectMessagesContacts);
        void load(GET_USER_CHANNELS_ROUTE, "channels", setChannels);
        return () => controller.abort();
    }, [attempt, setChannels, setDirectMessagesContacts]);

    function openAction(event, type) {
        opener.current = event.currentTarget;
        setAction(type);
    }

    function openContact(contact) {
        const state = useAppStore.getState();
        if (state.selectedChatType === "contact" && state.selectedChatData?._id === contact._id) return;
        state.setSelectedChatMessages([]);
        state.setSelectedChatData(contact);
        state.setSelectedChatType("contact");
    }

    const closeAction = () => setAction(null);
    const retry = () => {
        setStatus(initialStatus);
        setAttempt((count) => count + 1);
    };
    const recents = directMessagesContacts.slice(0, 6);
    const actionTitle = action === "message" ? "sidebar.newMessage" : action === "channel" ? "channel.create" : "sidebar.newConversation";
    const actionDescription = action === "message" ? "sidebar.newMessageDetail" : action === "channel" ? "channel.createDetail" : "sidebar.newConversationDetail";

    return (
        <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-card text-card-foreground">
            <header className="flex shrink-0 items-center justify-between gap-2 px-5 pb-4 pt-[calc(1.125rem+env(safe-area-inset-top))] md:pt-6">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><MessageCircle aria-hidden="true" size={18} strokeWidth={1.75} /></span>
                    <span className="truncate text-[1.15rem] font-semibold tracking-tight">Amazing</span>
                </div>
                <button type="button" aria-label={t("contacts.search")} aria-haspopup="dialog" className="zen-icon shrink-0 hover:bg-muted" onClick={(event) => openAction(event, "message")}>
                    <Search aria-hidden="true" size={20} strokeWidth={1.65} />
                </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
                {recents.length > 0 && (
                    <section aria-label={t("sidebar.recent")} className="mb-6 border-b border-border pb-4">
                        <div className="flex gap-2 overflow-x-auto py-1 pl-1 pr-2 [scrollbar-width:thin]">
                            <button type="button" aria-haspopup="dialog" className="flex w-[3.5rem] shrink-0 flex-col items-center gap-1.5 rounded-xl py-1 text-xs font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={(event) => openAction(event, "message")}>
                                <span className="grid size-12 place-items-center rounded-full border border-dashed border-muted-foreground/60 text-foreground"><Plus aria-hidden="true" size={19} strokeWidth={1.55} /></span>
                                {t("sidebar.new")}
                            </button>
                            {recents.map((contact) => (
                                <button type="button" key={contact._id} aria-label={[contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.email} className="flex w-[3.5rem] shrink-0 flex-col items-center gap-1.5 rounded-xl py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => openContact(contact)}>
                                    <PersonAvatar person={contact} className="size-12" />
                                    <span className="w-full truncate text-center">{contact.firstName || contact.email}</span>
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                <h1 id="chat-list-title" tabIndex={-1} className="mb-4 rounded text-[1.65rem] font-semibold leading-tight tracking-tight">{t("sidebar.chats")}</h1>
                <section aria-labelledby="sidebar-dm-heading" className="mb-5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                        <h2 id="sidebar-dm-heading" className="zen-eyebrow text-muted-foreground">{t("sidebar.direct")}</h2>
                        <button type="button" aria-label={t("sidebar.newMessage")} aria-haspopup="dialog" className="zen-icon shrink-0 text-muted-foreground hover:bg-muted" onClick={(event) => openAction(event, "message")}><Plus aria-hidden="true" size={17} /></button>
                    </div>
                    {directMessagesContacts.length > 0 && <ContactList contacts={directMessagesContacts} />}
                    {(directMessagesContacts.length === 0 || status.contacts === "error") && (
                        <ListState status={status.contacts} emptyKey="sidebar.noDirect" onRetry={retry} />
                    )}
                </section>
                <section aria-labelledby="sidebar-channel-heading" className="border-t border-border pt-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                        <h2 id="sidebar-channel-heading" className="zen-eyebrow text-muted-foreground">{t("sidebar.channels")}</h2>
                        <button type="button" aria-label={t("channel.create")} aria-haspopup="dialog" className="zen-icon shrink-0 text-muted-foreground hover:bg-muted" onClick={(event) => openAction(event, "channel")}><Plus aria-hidden="true" size={17} /></button>
                    </div>
                    {channels.length > 0 && <ContactList contacts={channels} isChannel />}
                    {(channels.length === 0 || status.channels === "error") && (
                        <ListState status={status.channels} emptyKey="sidebar.noChannels" onRetry={retry} />
                    )}
                </section>
            </div>

            <footer className="flex shrink-0 items-center gap-3 border-t border-border px-5 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] md:flex-col md:items-stretch md:pb-4">
                <button data-new-conversation type="button" aria-haspopup="dialog" className="zen-pill inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" onClick={(event) => openAction(event, "start")}>
                    <Plus aria-hidden="true" size={19} strokeWidth={1.75} />{t("sidebar.new")}
                </button>
                <ProfileInfo />
            </footer>

            <Dialog.Root open={Boolean(action)} onOpenChange={(open) => { if (!open) closeAction(); }}>
                <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/[.15] backdrop-blur-[3px] dark:bg-black/[.55]" />
                    <Dialog.Content
                        className="fixed inset-x-0 bottom-[max(0px,calc(100dvh_-_var(--app-viewport,100dvh)))] z-50 mx-auto max-h-[min(90dvh,var(--app-viewport,90dvh))] w-full max-w-[28rem] overflow-y-auto overscroll-contain rounded-t-[1.75rem] border border-border bg-card px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-card-foreground shadow-lg md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[calc(100%_-_2rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[1.5rem] md:p-6"
                        onOpenAutoFocus={(event) => {
                            if (action === "start") return;
                            const field = event.currentTarget?.querySelector("input");
                            if (field) {
                                event.preventDefault();
                                field.focus();
                            }
                        }}
                        onCloseAutoFocus={(event) => {
                            event.preventDefault();
                            if (opener.current?.getClientRects().length) opener.current.focus();
                        }}
                    >
                        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-8 rounded-full bg-muted-foreground/[.35] md:hidden" />
                        <div className="mb-4 pr-11">
                            <Dialog.Title className="text-xl font-semibold tracking-tight">{t(actionTitle)}</Dialog.Title>
                            <Dialog.Description className="mt-1 text-sm text-muted-foreground">{t(actionDescription)}</Dialog.Description>
                        </div>
                        <Dialog.Close className="zen-icon absolute right-3 top-5 hover:bg-muted md:top-4" aria-label={t("common.close")}>
                            <X aria-hidden="true" size={18} />
                        </Dialog.Close>
                        {action === "start" && (
                            <div className="space-y-2">
                                <ActionRow icon={MessageCircle} title={t("sidebar.newMessage")} detail={t("sidebar.newMessageDetail")} onClick={() => setAction("message")} />
                                <ActionRow icon={Hash} title={t("channel.create")} detail={t("channel.createDetail")} onClick={() => setAction("channel")} />
                                <Dialog.Close className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-muted px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("common.cancel")}</Dialog.Close>
                            </div>
                        )}
                        {action === "message" && <NewDM onComplete={closeAction} />}
                        {action === "channel" && <CreateChannel onComplete={closeAction} />}
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>
        </div>
    );
}

// eslint-disable-next-line react/prop-types
function ListState({ status, emptyKey, onRetry }) {
    const { t } = useI18n();
    return (
        <div className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-sm text-muted-foreground">
            <p role="status">{t(status === "loading" ? "sidebar.loading" : status === "error" ? "sidebar.loadError" : emptyKey)}</p>
            {status === "error" && <button type="button" className="min-h-11 rounded-lg px-2 font-medium text-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onRetry}>{t("common.retry")}</button>}
        </div>
    );
}

// eslint-disable-next-line react/prop-types
function ActionRow({ icon: Icon, title, detail, onClick }) {
    return (
        <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-start hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-foreground"><Icon aria-hidden="true" size={18} strokeWidth={1.75} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
            </span>
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>
    );
}
