# Store screenshots

The app has a screenshot mode: a Release build made with `EXPO_PUBLIC_SCREENSHOT_MODE=1` opens
`dev.nedaa.app://screenshot/<screen>?locale=&seed=&theme=`, seeds the screen's state and draws it.
This tool drives that link with [Maestro](https://maestro.dev) and turns the captures into store
images.

It works in two steps:

1. **raw** captures screens on a simulator or emulator, with no captions, into
   `tmp/screenshots-raw/<platform>/<locale>/<theme>/<device>/<screen>.png`. It runs in every
   locale the app ships.
2. **compose** draws the store images from those captures: caption, device mockup, store size. It
   writes `fastlane/screenshots/ios` and `fastlane/metadata/android`. It runs only in the locales
   that have caption copy, and names each locale it leaves out.

Run it from the repo root with `bun run screenshots -- <command>`, or from this folder with
`bun run.ts <command>`.

## Capture raw screens

```bash
bun run.ts --list                                   # platforms, devices, locales, themes, screens
bun run.ts raw                                      # every ready screen, every locale and theme
bun run.ts raw --locales=ms,ur --screens=qibla,qada --themes=light
bun run.ts raw --devices=ipad-13
bun run.ts raw --devices=iphone-6.9 --on=my-simulator   # run that device on a simulator you name
bun run.ts raw --devices="iPhone Air"               # any simulator or emulator, at its own size
bun run.ts raw --platform=android --devices=android-tablet-10
```

- Each list flag takes a comma list or `all`.
- A capture already on disk is kept. `--force` takes it again.
- A shut-down iOS simulator is booted. An Android emulator must already be running
  (`emulator -avd <name>`).
- A device named outside the registry is captured at its own size, in a folder named after it.
  Compose does not use these captures.

### The capture build needs the API

A shot with a scenario fetches its day's prayer times from the API before it opens, so
the app must be built with `EXPO_PUBLIC_API_URL` set. A worktree has no `.env.local`;
copy the one from the main checkout, or export the variable for the build.

When no ready signal comes, the app has logged why:

- The shot fails at once with "no prayer times for <place>" when the fetch fails.
- The fetch's own error is in `Documents/logs/prayertimes.log` in the app's container
  (`xcrun simctl get_app_container <device> <bundle-id> data` on iOS).

## Compose the store images

```bash
bun run.ts compose                                  # caption locales, default device
bun run.ts compose --devices=all --platform=ios
bun run.ts frame --screens=prayer-times --locales=ar --themes=dark   # website device frame
bun run.ts frame --out=/absolute/folder                # frames into that folder only
bun run.ts frame --only=website-prayer-times          # frames stills from the shots command
bun run.ts frame --platform=android --screens=qibla   # Android raws; the default is iOS
bun run.ts feature-graphic                          # Google Play 1024x500 banner
```

Compose reads only raw captures. If one is missing, it stops and prints the `raw` command that
captures it. A run without `--screens` also deletes the numbered images the plan does not write.

The frame step writes to `../website/src/assets/screenshots` unless `--out` names an absolute
folder; it then writes nothing outside that folder.

Caption copy lives in `render-variant.ts` and `feature-graphic.ts`. Both are keyed by
`CAPTION_LOCALES` in `locales.ts`. Locales come from the app's own list in `src/enums/app.ts`, and
text direction from `src/utils/locale.ts`, so a new app locale needs no change here to be captured.

## Add a device

Add one entry to `DEVICES` in `devices.ts`:

```ts
{
  id: "iphone-6.3",
  platform: PLATFORM.IOS,
  model: /^iPhone-\d+-Pro$/,            // an iOS device type, or an Android AVD name
  store: { width: 1206, height: 2622, chrome: CHROME.IPHONE },   // leave out for raw only
},
```

`model` finds the device on this machine. `--list` shows which simulators and emulators match each
entry. For Google Play, also set `store.playFolder` to the folder the images go in, such as
`sevenInchScreenshots`.

## Add a screen

1. In the app, give the screen a preset and a path. See `src/constants/Screenshot.ts` and
   `src/screenshot-mode/`. The screen must render its ready marker (`screenshotReadyId`).
2. Add it to `SCREENS` in `screenshot-plan.ts` with its seed. Add `content` (an element to wait
   for) and `tap` (a point to press first) if the screen needs them.
3. To ship it, put it in `STORE_PLAN` and give it caption copy in `HERO_COPY`.
4. Run `bun test scripts` from the repo root. The tests check every screen against every app
   locale.

## Quran shots need the Mushaf pages first

A fresh simulator or emulator has no pages, so the `quran` screen shows the text view with the
download card. Run `flows/setup-quran.yaml` (`setup-quran.android.yaml` on Android) once with
Maestro before a run. It taps the card's "Download the pages" button and waits until the button is
gone, so it needs the device's network. Running it again on a set-up device does nothing.
