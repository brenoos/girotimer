import * as Application from 'expo-application';
import { getLocales } from 'expo-localization';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { create } from 'zustand';

import { mustUpdate, readAppStoreLookup, shouldLook } from '@/core/storeUpdate';
import { isMainPage } from '@/core/update';
import { useFocusMode } from '@/state/focus';

/**
 * A new version in the store must be taken (rules in src/core/storeUpdate.ts):
 * while it waits, the app shows only `UpdateRequired`. iOS asks the App Store;
 * Android asks Google Play (modules/giro-store-update), which also opens its
 * own update screen. In development nothing is asked; try the screen with
 * `giroSimulatedStore.newVersion()` in the console.
 */

type PlayUpdate = {
  isUpdateAvailable: () => Promise<boolean>;
  startUpdate: () => Promise<boolean>;
};

const play =
  Platform.OS === 'android' ? requireOptionalNativeModule<PlayUpdate>('GiroStoreUpdate') : null;

const PLAY_URL = `https://play.google.com/store/apps/details?id=${Application.applicationId ?? 'app.giro.timer'}`;
/** The App Store can take its time; past this, the app opens as always. */
const ASK_TIMEOUT_MS = 8_000;

type StoreUpdate = {
  /** A newer version waits in the store: where to get it. Null while none does. */
  required: { url: string } | null;
};

export const useStoreUpdate = create<StoreUpdate>(() => ({ required: null }));

async function askAppStore(): Promise<string | null> {
  const installed = Application.nativeApplicationVersion;
  const bundleId = Application.applicationId;
  if (!installed || !bundleId) return null;
  const country = (getLocales()[0]?.regionCode ?? 'US').toLowerCase();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ASK_TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=${country}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const release = readAppStoreLookup(await response.json());
    const required = mustUpdate({
      installed,
      release,
      systemVersion: String(Platform.Version),
      now: Date.now(),
    });
    return required && release ? release.url : null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Where a newer version waits, or null: none, no network, or any doubt. */
async function ask(): Promise<string | null> {
  if (__DEV__) return null;
  try {
    if (Platform.OS === 'ios') return await askAppStore();
    if (play && (await play.isUpdateAvailable())) return PLAY_URL;
  } catch (error) {
    console.warn('Store check failed', error);
  }
  return null;
}

let taking = false;

/**
 * The update screen's button: Play's own update on Android, the store's page
 * otherwise. One at a time: the check opens Play's update by itself, and a tap
 * while it is up must not open a second one.
 */
export async function takeStoreUpdate(): Promise<void> {
  const required = useStoreUpdate.getState().required;
  if (!required || taking) return;
  taking = true;
  try {
    if (play && (await play.startUpdate().catch(() => false))) return;
    await Linking.openURL(required.url).catch((error: unknown) =>
      console.warn('Store not opened', error),
    );
  } finally {
    taking = false;
  }
}

function whenNotSolving(): Promise<void> {
  if (!useFocusMode.getState().active) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useFocusMode.subscribe(({ active }) => {
      if (active) return;
      unsubscribe();
      resolve();
    });
  });
}

/** Asks the store as the app opens, and again when it comes back after a while. */
export function useStoreUpdateCheck(pathname: string): void {
  const currentPathname = useRef(pathname);
  useEffect(() => {
    currentPathname.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const look = async () => {
      const url = await ask();
      if (url === null) return;
      // The answer may come once a solve has begun: the screen waits for it to end.
      await whenNotSolving();
      useStoreUpdate.setState({ required: { url } });
      // Play shows its own update screen at once; ours stays under it.
      if (play) void takeStoreUpdate();
    };
    void look();
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        leftAt = Date.now();
        return;
      }
      if (state !== 'active' || leftAt === null) return;
      const moment = {
        awayMs: Date.now() - leftAt,
        mainPage: isMainPage(currentPathname.current),
        solving: useFocusMode.getState().active,
      };
      leftAt = null;
      if (shouldLook(moment)) void look();
    });
    return () => subscription.remove();
  }, []);
}

declare global {
  var giroSimulatedStore: { newVersion: () => void; clear: () => void } | undefined;
}

if (__DEV__) {
  globalThis.giroSimulatedStore = {
    newVersion: () =>
      useStoreUpdate.setState({
        required: { url: Platform.OS === 'ios' ? 'https://apps.apple.com' : PLAY_URL },
      }),
    clear: () => useStoreUpdate.setState({ required: null }),
  };
}
