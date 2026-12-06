# Contributing to Nedaa

Thanks for taking the time. Nedaa is a prayer times app for iOS and Android, and it stays free with no ads and no tracking.

Three documents cover the code:

- [`ARCHITECTURE.md`](../ARCHITECTURE.md): where each kind of code lives and where a new feature goes.
- [`docs/CODE_RULES.md`](../docs/CODE_RULES.md): the code conventions, each with its technical reason.
- [`docs/DEV-README.md`](../docs/DEV-README.md): prerequisites, simulators, troubleshooting.

## Before you write code

Open an issue first if the change is more than a small fix. It lets us agree on the approach and point you at the parts of the codebase you'll need, so your time goes into something we can merge.

Small fixes (a typo, a crash with an obvious cause, a broken link) can go straight to a pull request. Issues labelled `good first issue` are small and self-contained; they are a good place to start.

## Setup

Nedaa uses **bun** as its package manager and its script runner. Install the version in `.bun-version`.

```bash
git clone https://github.com/NedaaDevs/nedaa
cd nedaa
bun install
cp .env.example .env
```

Use bun for every install and script, not `npm`, `npx` or `yarn`: mixing them breaks the installed tools. If that happens, `bun install` fixes it.

Then run the app:

```bash
bun run ios        # iOS simulator (needs a Mac and Xcode)
bun run android    # Android emulator, Google services build
```

## Running checks

Run these once before you push:

```bash
bun run lint
bun run typecheck
bun run format:check
```

Run tests once, not in watch mode:

```bash
CI=true bunx jest src/stores/__tests__/toast.test.ts --watchAll=false --watchman=false --ci --forceExit
```

Replace the path with the test file or folder you changed. Leave it out to run the whole suite (several minutes). Two commands look right but are wrong here: `bun run test` starts Jest in watch mode and never exits, and `bun test` runs bun's own test runner instead of the project's Jest suite.

Tests live in a `__tests__/` folder next to the code they test.

[Lefthook](https://github.com/evilmartians/lefthook) runs git hooks: on commit it formats and lints the staged files, and on push it runs the format check, lint and typecheck. CI runs the same checks and the full Jest suite.

## Branches and commits

- Branch off `master` and open the pull request against `master`. Don't push to `master` directly.
- Name the branch after the change: `fix/alarm-snooze-after-dismiss`, `feat/qibla-calibration-hint`.
- A commit message is one line, `type(scope): what changed`, with no body:

  ```
  fix(alarm): stop snooze firing after dismiss
  feat(qibla): add calibration hint
  docs(readme): correct calculation method count
  ```

  Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `chore`, `ci`. The scope is the feature or area: `alarm`, `athkar`, `quran`, `widget`, `deps`...

- Keep history linear. Update your branch with `git rebase origin/master`, never `git merge`. A pull request with a merge commit is asked to rebase.

## Pull requests

- **Keep it under 100 changed files.** Split anything bigger into pull requests that each make sense alone.
- One change per pull request. A refactor you noticed along the way goes in its own.
- Describe what changed and how you checked it. For a UI change, add screenshots on iOS and Android, in English and Arabic (Arabic shows right-to-left problems).
- Every new string goes into `en.json` and `ar.json`. If you can't write the Arabic, say so in the pull request and we'll add it.

## Dependencies and services

- **Ask in an issue before adding a dependency**, including a dev dependency. Every package is code we review, update and ship on two platforms.
- **A new runtime dependency on a paid or third-party service needs a cost note and a self-hosted option.** The pull request says what the service charges and how the feature works without it. Existing features avoid billed services: the location picker, for example, searches a city database on the device instead of calling a map API.
- **Assets are self-hosted.** Fonts, audio, images and data files ship in the app or come from Nedaa's own CDN, not from a third-party CDN.
- **The API is a stateless proxy with no database.** A feature that would need the server to store user data doesn't fit; keep that data on the device.

## Running without the API

Prayer times, Quran downloads, and feedback go through our API, and `.env.example` leaves `EXPO_PUBLIC_API_URL` blank. A fresh clone won't fetch any of those.

Most of the app doesn't need it. Athkar, the Qibla compass, Hijri dates and the converter, the Umrah guide, Qada, and all of the UI, theming, translations, and RTL work fine offline. If your change is in one of those areas, leave the URL empty and carry on.

If you're working on something that does need the API, email <support@nedaa.dev> and we'll give you a development endpoint. We don't publish it because it's unauthenticated and we cover the running costs.

## Translations

Translations are managed in [Crowdin](https://crowdin.com/project/nedaa-v2), not in pull requests.

If you want to translate, join the project there and pick your language. If your language isn't listed, open a discussion in Crowdin and we'll add it.

Two things to know if you're editing code that touches localization:

- `src/localization/locales/en.json` is the source of truth. Arabic (`ar.json`) is maintained by hand as well.
- Every other locale file is owned by Crowdin and gets overwritten on the next download. Don't edit them directly; your changes will disappear.

A language only becomes selectable once it's listed in `AppLocale` (`src/enums/app.ts`). We keep a locale gated there until its translation coverage is good enough to ship.

## Out of scope

Nedaa is deliberately narrow, and these are settled decisions rather than open questions:

- Ads, or any analytics or tracking SDK.
- Paid tiers, subscriptions, or a premium build.
- User accounts, login, or cloud sync.
- A social feed, donations, or a halal restaurant directory.

The app is a prayer times companion. Features that make it a general-purpose Islamic super-app are out of scope.

## Questions

Email <support@nedaa.dev> or open an issue.
