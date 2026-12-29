import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n.jsx";
import { useAppStore } from "@/store";
import { SEARCH_CONTACT_ROUTES } from "@/utils/constants";
import PersonAvatar from "../person-avatar.jsx";

// eslint-disable-next-line react/prop-types
export default function NewDM({ onComplete }) {
    const { t } = useI18n();
    const inputRef = useRef(null);
    const [query, setQuery] = useState("");
    const [result, setResult] = useState(null);
    const searchTerm = query.trim();
    const currentResult = result?.term === searchTerm ? result : null;
    const selectContact = (contact) => {
        const { selectedChatType, selectedChatData, setSelectedChatType, setSelectedChatData, setSelectedChatMessages } = useAppStore.getState();
        if (selectedChatType !== "contact" || selectedChatData?._id !== contact._id) {
            setSelectedChatMessages([]);
            setSelectedChatData(contact);
            setSelectedChatType("contact");
        }
        onComplete();
    };

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    useEffect(() => {
        if (!searchTerm) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const { data } = await apiClient.post(SEARCH_CONTACT_ROUTES, { searchTerm }, {
                    withCredentials: true,
                    signal: controller.signal,
                });
                if (!controller.signal.aborted) setResult({ term: searchTerm, contacts: data.contacts || [] });
            } catch {
                if (!controller.signal.aborted) setResult({ term: searchTerm, error: true });
            }
        }, 220);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [searchTerm]);

    return (
        <div className="space-y-3">
            <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    ref={inputRef}
                    value={query}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        if (event.target.value.trim() !== searchTerm) setResult(null);
                    }}
                    aria-label={t("contacts.search")}
                    placeholder={t("contacts.search")}
                    type="search"
                    className="h-12 rounded-2xl bg-background pl-11 text-base sm:text-sm"
                />
            </div>
            {!currentResult?.contacts?.length && (
                <p role="status" className="rounded-2xl bg-muted px-4 py-5 text-center text-sm text-muted-foreground">
                    {t(!searchTerm ? "contacts.searchHint" : !currentResult ? "contacts.searching" : currentResult.error ? "contacts.searchError" : "contacts.noResults")}
                </p>
            )}
            {currentResult?.contacts?.length > 0 && (
                <ul className="max-h-[min(42dvh,18rem)] overflow-y-auto overscroll-contain pr-1">
                    {currentResult.contacts.map((contact) => {
                        const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
                        return (
                            <li key={contact._id}>
                                <button type="button" className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => selectContact(contact)}>
                                    <PersonAvatar person={contact} className="size-10" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold">{name || contact.email}</span>
                                        {name && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{contact.email}</span>}
                                    </span>
                                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
