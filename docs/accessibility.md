# Accessibility

These are rules, not goals. Each names the test under `src/**/__tests__/` that
checks it (`bunx jest <name>`); the rest are checked by hand. Quran screens
keep some sizes and press components of their own, each listed with a reason
in `touchTarget.test.ts` and `typeFloor.test.ts`.

## Targets

1. Every control outside the Quran screens is at least 44 pt each way
   (`$target`), a tab 56 pt (`$targetTab`). A small icon keeps its drawn size
   and grows its touch box with `touchPad`, `touchBox` or `touchFloor`.
   `touchTarget.test.ts` reads every `.tsx` file for this.
2. Outside `src/components/ui/` and the Quran screens, controls use
   `ui/Pressable`, never React Native's press components. `touchTarget.test.ts`.

## Screen readers

1. `Pressable`, `Card.Pressable` and `Button` are buttons unless the caller
   names another role; disabled, they report it. `primitiveContract.test.tsx`.
2. `controlProblems()` fails a test on any rendered control with no role, no
   name or a target under 44 pt. A screen without such a test is checked by
   hand.
3. Every translation key the source names resolves, so no one hears a raw key.
   `usedKeys.test.ts`.
4. A screen's title is a header. `screenHeader.test.tsx`.
5. A choice group says which option is selected; a stepper or stepped slider
   is one adjustable element that speaks its value. `segmentedChoice`,
   `stepper` and `steppedSlider` tests.
6. An open sheet keeps the reader inside it, moves focus to its title, closes
   on the iOS escape gesture and returns focus to its opener.
   `actionsheetA11y.test.tsx`.
7. A status that changes on screen is spoken through `ui/live-region`: an
   announcement on iOS, a live region on Android. `liveRegion.test.tsx`.
8. In Arabic, a spoken time names the hour in words and the part of the day,
   since iOS speech rewrites clock digits. `useClockTime` returns it.
   `spokenClockTime.test.ts`.
9. An error line puts a warning sign beside its sentence. `errorLine.test.tsx`.

## Motion and transparency

1. Every animated primitive in `src/components/ui/` reads `useReducedMotion`.
   Under Reduce Motion a change lands at once or fades; nothing slides, scales
   or glides. Each primitive's "reduced motion" test pins this, except
   skeleton, toast and swipe-to-remove, which are checked by hand.
2. A hold-to-confirm still fills, since the fill shows the time left.
   `holdFill.test.tsx`.
3. Under Reduce Transparency, bar material is opaque. `material.test.tsx`.

## Text

1. Text follows the in-app text size (1, 1.15, 1.3 or 1.5 times), not the
   system font scale: `ui/Text` sets `allowFontScaling={false}`. At a system
   scale of 1.15 or more the app offers the nearest size.
   `textSizeOffer.test.ts`.
2. No type token, and no literal font size outside the Quran screens, is under
   11 pt. `typeFloor.test.ts`.

## Right to left

1. Text is written in the app's direction, not the phone's.
   `textDirection.test.tsx`.
2. A switch puts On at the app's end for any phone and app direction.
   `switch.test.tsx`.
3. Arabic and Urdu are set in IBM Plex Sans Arabic, picked by locale and never
   named in a component. `font-literals.test.ts`.

## Contrast

1. Text colours reach 4.5:1 on each theme's weakest surface; the icon-only
   `warn` reaches 3:1. `Palette.test.ts`.
2. Text on the sky and on button fills reaches 4.5:1. `skyContrast.test.ts`,
   `inkOnAccent.test.ts`.
3. The app does not run the design system's `check-contrast.mjs`; a pairing
   these tests do not list is checked by hand.
