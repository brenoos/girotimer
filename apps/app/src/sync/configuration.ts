import { readConfiguration } from '@/core/sync/configuration';

/** Null when this build has no accounts. Expo copies these into the app: only public values. */
export const configuration = readConfiguration(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_KEY,
);
