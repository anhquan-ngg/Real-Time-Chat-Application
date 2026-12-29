import { useState } from "react";
import { ChevronUp, LogOut, UserPen, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import Preferences from "@/components/preferences.jsx";
import { apiClient } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n.jsx";
import { useAppStore } from "@/store";
import { LOGOUT_ROUTE } from "@/utils/constants";
import PersonAvatar from "../person-avatar.jsx";

export default function ProfileInfo() {
    const { t } = useI18n();
    const userInfo = useAppStore((state) => state.userInfo);
    const setUserInfo = useAppStore((state) => state.setUserInfo);
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    async function logOut() {
        setBusy(true);
        try {
            const response = await apiClient.post(LOGOUT_ROUTE, {}, { withCredentials: true });
            if (response.status === 200) {
                const chat = useAppStore.getState();
                chat.closeChat();
                chat.setDirectMessagesContacts([]);
                chat.setChannels([]);
                setOpen(false);
                setUserInfo(null);
                navigate("/auth");
            }
        } catch {
            toast.error(t("account.signOutError"));
        } finally {
            setBusy(false);
        }
    }

    if (!userInfo) return null;
    const fullName = [userInfo.firstName, userInfo.lastName].filter(Boolean).join(" ") || userInfo.email;

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger type="button" className="flex size-12 min-w-0 shrink-0 items-center justify-center gap-3 rounded-full border border-border bg-card text-start hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-14 md:w-full md:justify-start md:rounded-2xl md:px-3" aria-label={t("account.menu")}>
                <PersonAvatar person={userInfo} className="size-8 md:size-9" />
                <span className="hidden min-w-0 flex-1 truncate text-sm font-semibold md:block">{fullName}</span>
                <ChevronUp aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground md:block" />
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/[.15] backdrop-blur-[3px] dark:bg-black/[.55]" />
                <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[1.75rem] border border-border bg-card px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-card-foreground shadow-lg max-h-[90dvh] md:inset-x-auto md:bottom-6 md:left-5 md:w-[calc(20rem_-_2.5rem)] md:rounded-[1.5rem] md:pb-5 lg:w-[calc(22rem_-_2.5rem)]">
                    <div className="mb-4 flex items-center gap-3 pr-9">
                        <PersonAvatar person={userInfo} className="size-11" />
                        <div className="min-w-0">
                            <Dialog.Title className="truncate text-base font-semibold">{fullName}</Dialog.Title>
                            <Dialog.Description className="truncate text-xs text-muted-foreground">{t("account.menu")}</Dialog.Description>
                        </div>
                    </div>
                    <Dialog.Close className="zen-icon absolute right-3 top-3 hover:bg-muted" aria-label={t("common.close")}>
                        <X aria-hidden="true" size={18} />
                    </Dialog.Close>
                    <div className="mb-2 border-y border-border py-3">
                        <Preferences />
                    </div>
                    <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-start text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { setOpen(false); navigate("/profile"); }}>
                        <UserPen aria-hidden="true" size={17} />{t("account.edit")}
                    </button>
                    <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-start text-sm font-medium text-destructive hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" disabled={busy} onClick={logOut}>
                        <LogOut aria-hidden="true" size={17} />{t(busy ? "account.signingOut" : "account.signOut")}
                    </button>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
