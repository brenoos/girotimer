import { create } from 'zustand';

// The web takes its new versions on its own (appUpdate.web.ts): there is no store to ask.

export const useStoreUpdate = create<{ required: { url: string } | null }>(() => ({
  required: null,
}));

export async function takeStoreUpdate(): Promise<void> {}

export function useStoreUpdateCheck(pathname: string): void {
  void pathname;
}

declare global {
  var giroSimulatedStore: { newVersion: () => void; clear: () => void } | undefined;
}

// The update screen is the native one; in development the web can show it too, to look at.
if (__DEV__) {
  globalThis.giroSimulatedStore = {
    newVersion: () => useStoreUpdate.setState({ required: { url: 'https://apps.apple.com' } }),
    clear: () => useStoreUpdate.setState({ required: null }),
  };
}
