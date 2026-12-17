import * as Updates from 'expo-updates';

/**
 * When the update the app runs now was published (EAS Update), or null while
 * it runs the code its build came with. Shown in About, next to the version:
 * the build number alone doesn't say which code is running.
 */
export function updateStamp(): Date | null {
  if (!Updates.isEnabled || Updates.isEmbeddedLaunch) return null;
  return Updates.createdAt;
}
