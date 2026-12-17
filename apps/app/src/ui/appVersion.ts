import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The version people have installed, as the stores know it.
 *
 * On iOS and Android it is the binary's own (`CFBundleShortVersionString` /
 * `versionName`) and its build number (`CFBundleVersion` / `versionCode`,
 * raised by EAS on each build): an update over the air changes neither, and
 * About says when it was published instead (`updateStamp`). On web, where
 * there is no binary, it is the version the site was built with, from
 * app.json (written by release-please, docs/RELEASE.md).
 */
export function appVersion(): { version: string | null; build: string | null } {
  if (Platform.OS === 'web') return { version: Constants.expoConfig?.version ?? null, build: null };
  return {
    version: Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? null,
    build: Application.nativeBuildVersion,
  };
}
