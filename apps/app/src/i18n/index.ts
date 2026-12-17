import { createInstance } from 'i18next';
import { useEffect } from 'react';
import { initReactI18next } from 'react-i18next';

import type { Language } from '@/core/language';
import { usePreferences } from '@/state/preferences';

import enUS from './en-US.json';
import ptBR from './pt-BR.json';

/** Native names, shown the same in every language. */
export const languageNames: Record<Language, string> = {
  'en-US': 'English',
  'pt-BR': 'Português',
};

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources: {
    'en-US': { translation: enUS },
    'pt-BR': { translation: ptBR },
  },
  lng: usePreferences.getState().language,
  fallbackLng: 'en-US',
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Keeps i18next in sync with the language preference. */
export function useLanguageSync() {
  const language = usePreferences((store) => store.language);
  useEffect(() => {
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [language]);
}

export default i18n;
