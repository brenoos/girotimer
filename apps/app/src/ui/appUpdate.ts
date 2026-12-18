import * as Updates from 'expo-updates';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { LOOK_AGAIN_MS } from '@/core/storeUpdate';
import { canUpdate } from '@/core/update';
import { settled } from '@/db/guard';

import { hasLayer } from './components/layers';

/**
 * Updates over the air on iOS and Android (EAS Update; see appUpdate.web.ts for
 * the web). As the app opens, expo-updates looks for one without holding the
 * splash screen (`updates` in app.json). It downloads quietly and is taken at
 * the next opening, or before that at the same safe moment as on the web
 * (src/core/update.ts): the app out of sight, on a main page, nothing open and
 * no solve under way. Back in front after a while, it looks again.
 */
export function useAppUpdate(pathname: string): void {
  const { isUpdatePending } = Updates.useUpdates();
  const currentPathname = useRef(pathname);
  const pending = useRef(isUpdatePending);

  useEffect(() => {
    currentPathname.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!Updates.isEnabled) return;
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        leftAt = Date.now();
        if (pending.current) take(currentPathname.current);
      } else if (state === 'active') {
        if (leftAt !== null && Date.now() - leftAt >= LOOK_AGAIN_MS) void look();
        leftAt = null;
      }
    });
    return () => subscription.remove();
  }, []);

  // Downloaded while the app was already out of sight: take it now.
  useEffect(() => {
    pending.current = isUpdatePending;
    if (isUpdatePending && AppState.currentState !== 'active') take(currentPathname.current);
  }, [isUpdatePending]);
}

/** Restarts on the downloaded update, if nothing would be lost (the app is out of sight). */
function take(pathname: string) {
  const moment = {
    settled: settled(),
    layerOpen: hasLayer(),
    pathname,
    hidden: true,
    navigated: false,
    // The app is out of sight already; never while it opens (that is the web's case).
    opening: false,
  };
  if (!canUpdate(moment)) return;
  Updates.reloadAsync().catch((error: unknown) => console.warn('Update not taken', error));
}

async function look() {
  try {
    const check = await Updates.checkForUpdateAsync();
    if (check.isAvailable) await Updates.fetchUpdateAsync();
  } catch (error) {
    // No network, or the server answered oddly: next time.
    console.warn('Update check failed', error);
  }
}

/** Only the web's page has a script waiting for the app to start. */
export function announceStart(): void {}

/** Native code never goes missing under a running app. */
export function useReloadForMissingCode(error: Error): boolean {
  void error;
  return false;
}
