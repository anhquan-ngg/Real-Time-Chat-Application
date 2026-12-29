import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n.jsx";
import { useAppStore } from "@/store";
import { CREATE_CHANNEL_ROUTE, GET_ALL_CONTACTS_ROUTES } from "@/utils/constants";

// eslint-disable-next-line react/prop-types
export default function CreateChannel({ onComplete }) {
    const { t, locale } = useI18n();
    const nameId = useId();
    const nameRef = useRef(null);
    const active = useRef(false);
    const [contacts, setContacts] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const [selected, setSelected] = useState([]);
    const [name, setName] = useState("");
    const [filter, setFilter] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        active.current = true;
        nameRef.current?.focus();
        return () => { active.current = false; };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        apiClient.get(GET_ALL_CONTACTS_ROUTES, { withCredentials: true, signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) setContacts(data.contacts || []);
            })
            .catch(() => {
                if (!controller.signal.aborted) setLoadError(true);
            });
        return () => controller.abort();
    }, [retryCount]);

    const matches = contacts?.filter(({ label }) => label.toLocaleLowerCase(locale).includes(filter.trim().toLocaleLowerCase(locale)));
    const toggleMember = (id) => setSelected((members) => members.includes(id) ? members.filter((member) => member !== id) : [...members, id]);

    async function submit(event) {
        event.preventDefault();
        if (!name.trim() || !selected.length || saving) return;
        setSaving(true);
        setError(false);
        const owner = useAppStore.getState().userInfo?.id;
        try {
            const { data } = await apiClient.post(CREATE_CHANNEL_ROUTE, {
                name: name.trim(),
                members: selected,
            }, { withCredentials: true });
            const store = useAppStore.getState();
            if (!data.channel || store.userInfo?.id !== owner) return;
            store.addChannel(data.channel);
            if (active.current) {
                store.setSelectedChatMessages([]);
                store.setSelectedChatData(data.channel);
                store.setSelectedChatType("channel");
                onComplete();
            }
        } catch {
            if (active.current) setError(true);
        } finally {
            if (active.current) setSaving(false);
        }
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">{t("channel.name")}</label>
                <Input id={nameId} ref={nameRef} value={name} onChange={(event) => setName(event.target.value)} required className="h-11 rounded-2xl bg-background text-base sm:text-sm" />
            </div>
            <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium">{t("channel.members")}</legend>
                {contacts && contacts.length > 0 && (
                    <div className="relative">
                        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={t("contacts.search")} placeholder={t("contacts.search")} type="search" className="h-11 rounded-2xl bg-background pl-9 text-base sm:text-sm" />
                    </div>
                )}
                {loadError ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                        <p role="alert" className="text-muted-foreground">{t("channel.contactsError")}</p>
                        <button type="button" className="rounded-md p-1 font-medium text-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { setLoadError(false); setRetryCount((count) => count + 1); }}>{t("common.retry")}</button>
                    </div>
                ) : !matches?.length ? (
                    <p role="status" className="rounded-xl bg-muted px-3 py-3 text-sm text-muted-foreground">{t(!contacts ? "channel.loadingContacts" : "contacts.noResults")}</p>
                ) : (
                    <ul className="max-h-[min(25dvh,9rem)] overflow-y-auto overscroll-contain rounded-xl border border-border p-1">
                        {matches.map(({ value, label }) => (
                            <li key={value}>
                                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted focus-within:bg-muted">
                                    <input type="checkbox" checked={selected.includes(value)} onChange={() => toggleMember(value)} className="size-4 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />
                                    <span className="min-w-0 break-all">{label}</span>
                                </label>
                            </li>
                        ))}
                    </ul>
                )}
                {selected.length > 0 && <p className="text-xs text-muted-foreground">{t("channel.selected", { count: selected.length })}</p>}
            </fieldset>
            {error && <p role="alert" className="text-sm text-destructive">{t("channel.createError")}</p>}
            <button type="submit" disabled={!name.trim() || !selected.length || saving} className="zen-pill min-h-11 w-full rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">
                {t(saving ? "channel.creating" : "channel.create")}
            </button>
        </form>
    );
}
