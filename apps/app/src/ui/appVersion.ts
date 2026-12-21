import * as Application from 'expo-application';
import { Platform } from 'react-native';

import { expo } from '../../app.json';

/**
 * The version of the code that is running, and the build it runs in.
 *
 * The version is app.json's (written by release-please, docs/RELEASE.md),
 * read into the bundle: an update over the air brings its own, so About says
 * what is really running, not what the binary was when it was installed. The
 * build number is the binary's (`CFBundleVersion` / `versionCode`, raised by
 * EAS on each build) and no update changes it; the web has none.
 *
 * Whether the store has a newer version is another question, asked of the
 * binary's own version in `storeUpdate.ts`.
 */
export function appVersion(): { version: string | null; build: string | null } {
  return {
    version: expo.version,
    build: Platform.OS === 'web' ? null : Application.nativeBuildVersion,
  };
}
