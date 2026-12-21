# Changelog

## [1.2.0](https://github.com/brenoos/giro/compare/v1.1.0...v1.2.0) (2026-12-20)


### Features

* Ask for a store review once, after a best ([#91](https://github.com/brenoos/giro/issues/91)) ([d3022e9](https://github.com/brenoos/giro/commit/d3022e997963985228c3b60dab4150c7c2cedc1f))
* Link to Giro on the App Store from the web app ([#85](https://github.com/brenoos/giro/issues/85)) ([bd4c0ad](https://github.com/brenoos/giro/commit/bd4c0ad052f9f65388134177060b81bfc45afa5f))


### Bug Fixes

* Say hello to QiYi cubes in short writes in Chrome on Android ([#84](https://github.com/brenoos/giro/issues/84)) ([6c93576](https://github.com/brenoos/giro/commit/6c93576aa50ec927a957a8c581a67c823ded4adc))
* Say that Bluetooth is off at the top of its screen, in a block of its own ([#87](https://github.com/brenoos/giro/issues/87)) ([4f7557a](https://github.com/brenoos/giro/commit/4f7557a60c099ac948155af766faf9eabe3a4c66))
* Show the version of the code that is running in About, also after an update over the air ([#88](https://github.com/brenoos/giro/issues/88)) ([27de5e1](https://github.com/brenoos/giro/commit/27de5e14f3f0ec6fa0efb3df048824091071fe1e))

## [1.1.0](https://github.com/brenoos/giro/compare/v1.0.2...v1.1.0) (2026-12-18)


### Features

* Terms of service, in the app and on the site ([#78](https://github.com/brenoos/giro/issues/78)) ([e7663aa](https://github.com/brenoos/giro/commit/e7663aa338c9378f7dcdab4319bc3af14e207529))


### Bug Fixes

* Know QiYi's other smart cubes by their names ([#83](https://github.com/brenoos/giro/issues/83)) ([36c1f7d](https://github.com/brenoos/giro/commit/36c1f7d313f2cef80b097e795b1a54d17dba922f))
* Stop telling Chrome on iPhone and iPad to use Chrome for Bluetooth ([#82](https://github.com/brenoos/giro/issues/82)) ([2fa3bd0](https://github.com/brenoos/giro/commit/2fa3bd09908fba7255942a21b199b8c789f23909))

## [1.0.2](https://github.com/brenoos/giro/compare/v1.0.1...v1.0.2) (2026-12-18)


### Bug Fixes

* Answer a missing web file with a 404 and recover a page whose code didn't load ([#74](https://github.com/brenoos/giro/issues/74)) ([69b9cd5](https://github.com/brenoos/giro/commit/69b9cd5d8a4bb4f3e8f37a744503d8eaedb6c46f))
* Keep large histories working on the web ([#72](https://github.com/brenoos/giro/issues/72)) ([4428f39](https://github.com/brenoos/giro/commit/4428f391d785efc1c08da6953285b164a7d9c390))
* Keep the web timer's keys and touches on the solve under way ([#67](https://github.com/brenoos/giro/issues/67)) ([943654c](https://github.com/brenoos/giro/commit/943654c36a87283f4d30fc86239af4bad46ac307))
* Match the privacy policy and manifest to the App Store label ([#71](https://github.com/brenoos/giro/issues/71)) ([542bd96](https://github.com/brenoos/giro/commit/542bd96682b21bddb0e878a7e313b0f989c314ce))
* Rescue the web database when the browser clears the site's storage ([#68](https://github.com/brenoos/giro/issues/68)) ([7677bab](https://github.com/brenoos/giro/commit/7677bab15a6bab5ad6bd0d570f11b1c810ee73df))
* Say in the privacy policy that Giro is for any age ([#73](https://github.com/brenoos/giro/issues/73)) ([ef1046d](https://github.com/brenoos/giro/commit/ef1046dc86d3877f11223c9d311b2c4f669f5f03))
* Send the Oncube link to the store's search for smart cubes ([#75](https://github.com/brenoos/giro/issues/75)) ([974da13](https://github.com/brenoos/giro/commit/974da132cb6712013549afdfa9a3375a554fb7ca))
* Show the Bluetooth search as soon as Bluetooth is ready ([#69](https://github.com/brenoos/giro/issues/69)) ([4e9a384](https://github.com/brenoos/giro/commit/4e9a38424c0ab78f327179b39b0d662027a9919f))


### Performance Improvements

* Read only the solves that changed after each stop ([#76](https://github.com/brenoos/giro/issues/76)) ([85ade7f](https://github.com/brenoos/giro/commit/85ade7f88c4f4aac93e269f467dd85cd174ab6fc))

## [1.0.1](https://github.com/brenoos/giro/compare/v1.0.0...v1.0.1) (2026-12-17)


### Bug Fixes

* Show the smart cube during the solve by default ([#63](https://github.com/brenoos/giro/issues/63)) ([6d1dbc5](https://github.com/brenoos/giro/commit/6d1dbc59268bcb1ca9bdf4c011af6cd7b6071a87))

## [1.0.0](https://github.com/brenoos/giro/compare/v0.1.0...v1.0.0) (2026-12-17)


### Features

* deploy the web to Cloudflare Pages ([#55](https://github.com/brenoos/giro/issues/55)) ([77f0950](https://github.com/brenoos/giro/commit/77f0950bce234e212bf163028a78e53d9a4b9685))
* Raise the version by semver with release-please, and show the build in About ([#54](https://github.com/brenoos/giro/issues/54)) ([16189c0](https://github.com/brenoos/giro/commit/16189c0d81b1bcf0ee58ca57d2a3d5c8ad26412b))


### Bug Fixes

* publish csTimer 0.1.5's source and an installable lockfile ([#56](https://github.com/brenoos/giro/issues/56)) ([4770abe](https://github.com/brenoos/giro/commit/4770abe14a8c312a4c0c0c632346add97e2d04f2))
* Ready the first store build: SDK patches, Play's update result, privacy manifest and a stuck splash ([#59](https://github.com/brenoos/giro/issues/59)) ([2e15ee7](https://github.com/brenoos/giro/commit/2e15ee765302a93d8b0ce39bc0455799dcee1724))
