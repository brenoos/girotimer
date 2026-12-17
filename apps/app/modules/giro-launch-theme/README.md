# giro-launch-theme

A local Expo module for iOS and Android: `setTheme('system' | 'light' | 'dark')` leaves the theme
chosen in Settings where the system side finds it at the next launch, before there is any
JavaScript. Without it the splash screen follows the system, and a dark app on a light phone opened
in white and then changed.

- **iOS:** the choice is kept in `UserDefaults` and given to the window as it appears. Before there
  is a window, iOS shows its own launch image for a moment, always in the system's theme: no app
  can change that. It fades into the chosen theme before the animation starts.
- **Android 12 and newer:** `UiModeManager.setApplicationNightMode`, which the system keeps for the
  app and uses for the splash screen too. Older versions have nothing like it: there the splash
  screen follows the system.

Loaded with `requireOptionalNativeModule` (`src/ui/launchTheme.ts`), so a build without it opens as
before.
