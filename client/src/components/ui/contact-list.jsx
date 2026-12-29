import { useMemo, useRef, useState } from "react";
import { Hash, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n.jsx";
import { cn } from "@/lib/utils";
import PersonAvatar from "@/pages/chat/components/contacts-container/components/person-avatar.jsx";
import { useAppStore } from "@/store";
import { DELETE_CHANNEL_ROUTE } from "@/utils/constants";

// API models are shared by chat state; the app does not ship runtime prop validators.
// eslint-disable-next-line react/prop-types
export default function ContactList({ contacts, isChannel = false }) {
    const { t, locale } = useI18n();
    const selectedId = useAppStore((state) => state.selectedChatData?._id);
    const selectedType = useAppStore((state) => state.selectedChatType);
    const userId = useAppStore((state) => state.userInfo?.id);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const deleteTrigger = useRef(null);
    const list = useRef(null);
    const formatter = useMemo(() => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }), [locale]);

    function openChat(contact) {
        const kind = isChannel ? "channel" : "contact";
        if (selectedId === contact._id && selectedType === kind) return;
        const store = useAppStore.getState();
        store.setSelectedChatMessages([]);
        store.setSelectedChatData(contact);
        store.setSelectedChatType(kind);
    }

    async function deleteChannel() {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        const id = deleteTarget._id;
        try {
            await apiClient.delete(`${DELETE_CHANNEL_ROUTE}/${id}`, { withCredentials: true });
            const store = useAppStore.getState();
            if (store.userInfo?.id !== userId) return;
            store.setChannels(store.channels.filter((channel) => channel._id !== id));
            if (store.selectedChatData?._id === id && store.selectedChatType === "channel") store.closeChat();
            setDeleteTarget((target) => target?._id === id ? null : target);
        } catch {
            toast.error(t("channel.deleteError"));
        } finally {
            setDeleting(false);
        }
    }

    return (
        <>
            <ul ref={list} className="space-y-1">
                {/* eslint-disable-next-line react/prop-types */}
                {contacts.map((contact) => {
                    const adminId = contact.admin?._id ?? contact.admin;
                    const active = selectedId === contact._id && selectedType === (isChannel ? "channel" : "contact");
                    const name = isChannel ? contact.name : [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.email;
                    const date = !isChannel && contact.lastMessageTime ? new Date(contact.lastMessageTime) : null;
                    const time = date && Number.isFinite(date.valueOf()) ? formatter.format(date) : null;

                    return (
                        <li key={contact._id} className={cn("flex items-center rounded-2xl", active ? "bg-selection" : "hover:bg-muted")}>
                            <button type="button" aria-current={active ? "true" : undefined} onClick={() => openChat(contact)} className="flex min-h-[3.6rem] min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                                {isChannel ? (
                                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Hash aria-hidden="true" size={17} /></span>
                                ) : <PersonAvatar person={contact} className="size-10" />}
                                <span className={cn("flex-1 truncate text-sm font-semibold", active && "text-link")}>{name}</span>
                                {time && <time dateTime={date.toISOString()} className="shrink-0 text-xs tabular-nums text-muted-foreground">{time}</time>}
                            </button>
                            {isChannel && adminId && adminId === userId && (
                                <button type="button" aria-haspopup="dialog" aria-label={t("channel.deleteLabel", { name })} className="zen-icon mr-1 shrink-0 text-muted-foreground hover:bg-card hover:text-destructive" onClick={(event) => { deleteTrigger.current = event.currentTarget; setDeleteTarget(contact); }}>
                                    <Trash2 aria-hidden="true" size={16} />
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
            {isChannel && (
                <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
                    <DialogContent
                        className="bg-card"
                        onOpenAutoFocus={(event) => {
                            const cancel = event.currentTarget?.querySelector('[data-cancel-delete]');
                            if (cancel) { event.preventDefault(); cancel.focus(); }
                        }}
                        onCloseAutoFocus={(event) => {
                            event.preventDefault();
                            const opener = deleteTrigger.current;
                            if (opener?.isConnected) opener.focus();
                            else (list.current?.querySelector("button") ?? document.querySelector("[data-new-conversation]"))?.focus();
                        }}
                    >
                        <DialogTitle>{t("channel.delete")}</DialogTitle>
                        <DialogDescription>{t("channel.deleteDescription", { name: deleteTarget?.name ?? "" })}</DialogDescription>
                        <div className="flex flex-wrap justify-end gap-2 pt-2">
                            <DialogClose asChild>
                                <button type="button" data-cancel-delete className="min-h-11 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("common.cancel")}</button>
                            </DialogClose>
                            <button type="button" disabled={deleting} className="zen-pill rounded-full bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50" onClick={deleteChannel}>{t(deleting ? "channel.deleting" : "channel.delete")}</button>
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
