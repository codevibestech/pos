# mobile — React Native

**Owner:** Dev 1

## Not decided yet: Expo vs React Native CLI

Recommendation was **Expo with development builds** (not Expo Go):

- OTA updates via EAS Update — push a GST rate or rounding fix the same day
  instead of waiting on Play Store review. For a compliance product that is an
  operational capability, not a convenience.
- One person is doing backend *and* mobile; Expo removes most Gradle/CocoaPods
  upkeep.
- `expo-sqlite` is first-party, and the entire offline story rests on it.
- EAS Build builds iOS without a Mac.

## Do this first, before any features

**Print a test receipt to a real Bluetooth thermal printer from a development
build.** ESC-POS libraries in the RN ecosystem are thinly maintained and some
need a config plugin for Android 12+ Bluetooth permissions. It works — but it is
the only part of the Expo decision that could genuinely go wrong, so find out in
week one, not month three.

Barcode scanning is built into `expo-camera`; no third-party dependency needed.

## Setup

```bash
pnpm init        # then add your own deps
```

Import shared logic from `@pos/domain` — never recompute tax locally.
