import { requireOptionalNativeModule } from 'expo';

import type { ThemePreference } from '@/state/preferences';

/** From `modules/giro-launch-theme` (iOS and Android). A build without it opens in the system's theme. */
const launchTheme = requireOptionalNativeModule<{ setTheme: (theme: ThemePreference) => void }>(
  'GiroLaunchTheme',
);

/** The next launch starts in this theme, from the splash screen on. */
export function setLaunchTheme(theme: ThemePreference): void {
  launchTheme?.setTheme(theme);
}
