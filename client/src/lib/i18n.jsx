import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { messages } from './translations';

const LanguageContext = createContext(null);
const storageKey = 'chat-language';
const locales = { en: 'en-US', vi: 'vi-VN' };

function initialLanguage() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'en' || stored === 'vi') return stored;
  } catch { /* Storage can be unavailable in a private browser. */ }
  return /^vi(?:-|$)/i.test(navigator.language) ? 'vi' : 'en';
}

// eslint-disable-next-line react/prop-types
export function I18nProvider({ children }) {
  const [language, setLanguage] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    try { window.localStorage.setItem(storageKey, language); } catch { /* In-memory UI still works. */ }
  }, [language]);

  const value = useMemo(() => ({
    language,
    locale: locales[language],
    setLanguage,
    t(key, values = {}) {
      const text = messages[key]?.[language === 'vi' ? 1 : 0] ?? key;
      return text.replace(/\{(\w+)\}/g, (word, name) => String(values[name] ?? word));
    },
  }), [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n() {
  return useContext(LanguageContext);
}
