import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, translate } from './messages';

const STORAGE_KEY = 'konoplay-locale';

const LocaleContext = createContext({
    locale: DEFAULT_LOCALE,
    setLocale: () => {},
    t: (key) => key
});

const normalizeLocale = (raw) => (SUPPORTED_LOCALES.includes(raw) ? raw : DEFAULT_LOCALE);

export const LocaleProvider = ({ children }) => {
    const [locale, setLocaleState] = useState(() => {
        if (typeof window === 'undefined') {
            return DEFAULT_LOCALE;
        }
        return normalizeLocale(window.localStorage.getItem(STORAGE_KEY));
    });

    const setLocale = useCallback((next) => {
        const value = normalizeLocale(next);
        setLocaleState(value);
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_KEY, value);
        }
    }, []);

    useEffect(() => {
        document.documentElement.lang = locale === 'ru' ? 'ru' : 'en';
    }, [locale]);

    const t = useCallback((key, vars) => translate(locale, key, vars), [locale]);

    const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

    return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export const useLocale = () => useContext(LocaleContext);

export default LocaleContext;