import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Platform } from 'react-native';

import { useDatabase } from '@/db/DatabaseProvider';
import { useAccount } from '@/state/account';
import { useFocusMode } from '@/state/focus';

/** After a change, wait for the ones that come right behind it (a +2, a batch). */
const SETTLE_MS = 1_500;
/** How often to look for changes made on other devices, with the app in front. */
const LOOK_MS = 30_000;

/**
 * Keeps this device and the account the same while the app is open: after a
 * change here, when the app comes to the front or back online, and every so
 * often. Never during a solve: it waits for the timer to stop.
 */
export function AccountSync() {
  const database = useDatabase();
  const { i18n } = useTranslation();
  const { language } = i18n;
  const accountId = useAccount((store) => store.account?.id);

  // Opening the app, signing in or changing the language.
  useEffect(() => {
    if (accountId) void useAccount.getState().tellLanguage(language);
  }, [accountId, language]);

  useEffect(() => {
    const { available, attach, sync } = useAccount.getState();
    if (!available) return;
    attach(database);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = (delay = SETTLE_MS) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void sync();
      }, delay);
    };
    const inFront = () => AppState.currentState === 'active';
    soon(0);

    const changes = addDatabaseChangeListener((event) => {
      // Clearing what was sent is a change too, but there is nothing to send.
      if (event.tableName !== 'sync_outbox' || useAccount.getState().syncing) return;
      if (useAccount.getState().account) soon();
    });
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') soon(0);
    });
    const focus = useFocusMode.subscribe(({ active }, previous) => {
      if (previous.active && !active) soon();
    });
    const look = setInterval(() => {
      if (inFront()) soon(0);
    }, LOOK_MS);
    const online = () => soon(0);
    if (Platform.OS === 'web') window.addEventListener('online', online);

    return () => {
      if (timer) clearTimeout(timer);
      changes.remove();
      state.remove();
      focus();
      clearInterval(look);
      if (Platform.OS === 'web') window.removeEventListener('online', online);
    };
  }, [database]);

  return null;
}
