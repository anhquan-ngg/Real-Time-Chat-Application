import { Languages, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useI18n } from '@/lib/i18n.jsx';

export default function Preferences() {
  const { resolvedTheme, setTheme } = useTheme();
  const { t, language, setLanguage } = useI18n();
  const isDark = resolvedTheme === 'dark';
  const ThemeIcon = isDark ? Moon : Sun;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="zen-icon border bg-card"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        aria-label={t('preferences.dark')}
        aria-pressed={isDark}
        title={t(isDark ? 'preferences.useLight' : 'preferences.useDark')}
      >
        <ThemeIcon size={18} aria-hidden="true" />
      </button>
      <label className="relative inline-flex min-h-11 items-center rounded-full border bg-card pl-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Languages size={17} aria-hidden="true" />
        <span aria-hidden="true" className="px-2 pr-3 text-sm font-semibold text-foreground">{language.toUpperCase()}</span>
        <select
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
          aria-label={t('preferences.language')}
          title={t('preferences.language')}
          className="absolute inset-0 w-full cursor-pointer rounded-full opacity-0"
        >
          <option value="en" lang="en">English</option>
          <option value="vi" lang="vi">Tiếng Việt</option>
        </select>
      </label>
    </div>
  );
}
