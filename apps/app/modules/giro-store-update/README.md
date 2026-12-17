# giro-store-update

A local Expo module, Android only: Google Play's immediate update (`isUpdateAvailable()`,
`startUpdate()`), from the official library `com.google.android.play:app-update`. Play says a
version is there only once it reaches the device, so asking never strands anyone.
`src/ui/storeUpdate.ts` asks when the app opens and shows the update screen while one is waiting.
Loaded with `requireOptionalNativeModule`, so a build without it never asks. iOS asks the App
Store from JavaScript instead.
