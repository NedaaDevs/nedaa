# Code conventions

How the code in this repo is written. [`ARCHITECTURE.md`](../ARCHITECTURE.md) shows where things live, and [`.github/CONTRIBUTING.md`](../.github/CONTRIBUTING.md) covers setup and pull requests.

Lint, typecheck and tests check most of these for you, so there is nothing to memorise.

## Basics

- Imports use the `@/` alias (`@/utils/date`), not relative paths.
- Code is ES modules with arrow functions:

  ```ts
  import { formatTime24Hour } from "@/utils/date";

  export const prayerLabel = (hour: number, minute: number) => {
    return formatTime24Hour(hour, minute);
  };
  ```

- Text the user reads goes through `t("key")`, with the English in `en.json` and the Arabic in `ar.json`. Other languages come from Crowdin.
- bun runs everything: `bun install`, `bun run lint`, `bunx jest`.

## Names instead of strings

Values the code checks or stores, like prayer ids or storage keys, are named constants in `src/constants/` or `src/enums/`:

```ts
export const DEVICE_CLASS = {
  COMPACT: "compact",
  EXPANDED: "expanded",
} as const;

export type DeviceClass = (typeof DEVICE_CLASS)[keyof typeof DEVICE_CLASS];
```

Code then writes `DEVICE_CLASS.COMPACT`, not `"compact"`, and the type comes from the object, so the two never drift apart.

## Reusing components

Screens are built from the components in `src/components/ui/`: buttons, cards, rows, sheets, switches and more. A value shown on more than one screen, like a prayer countdown, uses the same component everywhere, so it looks the same everywhere.

## Styling

Styling uses Tamagui tokens:

- Colours come from the theme, so light and dark mode work without extra code.
- Spacing and sizes use tokens like `$4`.
- Corner radius uses one of six names:

| Token      | Used for                       |
| ---------- | ------------------------------ |
| `$chip`    | small icons and options        |
| `$control` | buttons, inputs, tabs          |
| `$card`    | cards, rows, sections          |
| `$sheet`   | bottom sheets and large panels |
| `$hero`    | large feature cards            |
| `$pill`    | fully round: switches, chips   |

Phones and tablets differ by one switch: `useDeviceClass()` returns `COMPACT` or `EXPANDED`, and styles use the `$expanded` media prop.

`bunx tamagui generate-prompt` writes `tamagui-prompt.md`, a full list of tokens and themes.

## Animations and the React Compiler

The React Compiler optimises every component. Two habits keep it working:

- Reanimated shared values use `.get()` and `.set()`, not `.value`.
- Hook dependency lists are complete. A lint suppression there turns the compiler off for the whole component.

## Screens

A screen shows what most people need. Extra options live one step away in settings.

## Accessibility

Buttons, switches and other interactive elements have:

- a role (`accessibilityRole`) and a label (`accessibilityLabel`, translated through `t("a11y.*")`)
- a state when they have one, like `{ checked }` or `{ selected }`
- a touch area of at least 44×44pt

The components in `src/components/ui/` set most of this already.

## Comments

The repo is public. Comments explain what the code does and why, in a sentence or two.

## Native code

- `ios/` and `android/` are committed and include hand-written code, so the project doesn't use `expo prebuild`.
- Android has a Google build and a Huawei build. Google-only libraries sit behind an adapter, like `src/adapters/location.ts`. `bun run verify:android` builds both.
