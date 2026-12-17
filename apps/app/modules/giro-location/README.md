# giro-location

A local Expo module, Android only: `isLocationEnabled()` says whether the system's Location is on.
Android 6 to 11 find Bluetooth devices only with it on, and a search with it off finds nothing
without a word; `src/bluetooth/transport.ts` asks before searching and the Bluetooth screen says
so. Loaded with `requireOptionalNativeModule`, so a build without it searches as before.
