// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

const LOCAL_MODULE_ALIAS_MESSAGE =
  "Local modules run from a copy in node_modules, where `@/` does not resolve; keep app code out of them.";

// Only the audio engine knows the player library, so a change to the
// library stays in one file.
const AUDIO_LIBRARY_MESSAGE = "Play audio through @/services/audio/audioEngine.";
const AUDIO_LIBRARY_PATHS = [{ name: "react-native-nitro-player", message: AUDIO_LIBRARY_MESSAGE }];
const AUDIO_LIBRARY_PATTERNS = [
  { group: ["react-native-nitro-player/*"], message: AUDIO_LIBRARY_MESSAGE },
];

// Gesture Handler 3 marks its `Gesture` builder and factories @deprecated.
const GESTURE_BUILDER_DEPRECATIONS = {
  from: "package",
  package: "react-native-gesture-handler",
  name: [
    "Gesture",
    "Tap",
    "Pan",
    "Pinch",
    "Rotation",
    "Fling",
    "LongPress",
    "ForceTouch",
    "Native",
    "Manual",
    "Hover",
    "Race",
    "Simultaneous",
    "Exclusive",
  ],
};

const HAND_PAINTED_CARD = {
  selector: 'JSXAttribute[name.name="backgroundColor"][value.value="$backgroundSecondary"]',
  message: "Use <Card> (or Card.Pressable) instead of painting $backgroundSecondary by hand.",
};

// ui/Text scales its fontSize prop by the in-app text size; a fontSize in
// `style` wins over that prop and stays fixed.
const TEXT_STYLE_FONT_SIZE = {
  selector:
    'JSXOpeningElement[name.name="Text"] > JSXAttribute[name.name="style"] Property[key.name="fontSize"]',
  message: "Pass the size to Text as `size` or `fontSize`, not inside `style`, so it scales.",
};

// Routes in this list may import the opaque ground: alarm-complete draws its
// own themed ground; the rest are debug tools.
const OPAQUE_GROUND_ROUTES = [
  "src/app/alarm-complete.tsx",
  "src/app/settings/alarm-debug.tsx",
  "src/app/settings/athkar-audio-debug.tsx",
  "src/app/settings/background-debug.tsx",
  "src/app/settings/diagnostics-debug.tsx",
  "src/app/settings/quran-audio-debug.tsx",
  "src/app/settings/widgets-debug.tsx",
  "src/app/settings/feedback-prompts-debug.tsx",
];

const OPAQUE_GROUND_MESSAGE =
  "Routes may not import OpaqueBackground unless listed in OPAQUE_GROUND_ROUTES.";

module.exports = defineConfig([
  expoConfig,
  {
    // dist: build output. .expo, .tamagui: generated locally by the dev server
    // and `tamagui generate-prompt`. docs/design, .agents: local design and agent
    // files, not app code. scripts: standalone bun/node tooling (bun:sqlite,
    // import.meta) outside the Expo app's tsconfig, so the app lint can't resolve
    // their imports.
    ignores: ["dist/*", ".expo/**", ".tamagui/**", "docs/design/**", ".agents/**", "scripts/**"],
  },
  {
    // Every React Compiler rule runs at the preset severity (error): a hit is a
    // compiler bail-out for that component, not advisory noise. Reanimated shared
    // values read with .get() and write with .set(); the compiler treats
    // `.value =` as an illegal mutation.
    rules: {},
  },
  {
    // Type-aware pass flagging every use of an @deprecated API (e.g. reanimated's
    // runOnUI). Warning, not error: deprecations are advisory until the dep that
    // owns them is upgraded.
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      "@typescript-eslint/no-deprecated": ["warn", { allow: [GESTURE_BUILDER_DEPRECATIONS] }],
    },
  },
  {
    // tsc checks namespace members. The rule's ESM sniff misses Expo 58's
    // compiled files, where `export` follows a comment on the same line.
    files: ["**/*.{ts,tsx}"],
    rules: {
      "import/namespace": "off",
    },
  },
  {
    // Card owns the surface treatment (background, radius, elevation). Painting
    // $backgroundSecondary by hand is what drove the radius and padding drift
    // Card exists to fix. The ui/ primitives and the player/tab chrome that
    // legitimately paint their own surface are exempt below.
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["warn", HAND_PAINTED_CARD, TEXT_STYLE_FONT_SIZE],
    },
  },
  {
    // Primitives and chrome that own their surface: the ui/ building blocks, the
    // tab bar, and the audio player bars and sheet frames. The text size rule
    // still holds there.
    files: [
      "src/components/ui/**/*.tsx",
      "src/app/(tabs)/_layout.tsx",
      "src/components/athkar/AudioControls.tsx",
      "src/components/athkar/MiniPlayerBar.tsx",
      "src/components/athkar/PlayerBottomSheet.tsx",
    ],
    rules: {
      "no-restricted-syntax": ["warn", TEXT_STYLE_FONT_SIZE],
    },
  },
  {
    // The Mushaf page and its overlays size their text from the reader's own
    // Quran text size, not the app's.
    files: [
      "src/components/quran/AyahMarker.tsx",
      "src/components/quran/PageHeader.tsx",
      "src/components/quran/PageNumber.tsx",
      "src/components/quran/QuranSearchOverlay.tsx",
      "src/components/quran/SurahFrame.tsx",
      "src/components/quran/SurahInfoCard.tsx",
      "src/components/quran/TextPage.tsx",
      "src/components/quran/sheets/AyahActionSheet.tsx",
    ],
    rules: {
      "no-restricted-syntax": ["warn", HAND_PAINTED_CARD],
    },
  },
  {
    files: ["src/**/*.{ts,tsx,js,jsx}"],
    ignores: [
      "src/utils/appLogger.ts", // Logger failures fall back to the console.
      "src/utils/__tests__/appLogger.writer.test.ts", // The writer test observes the development console sink.
      "src/utils/customSoundTest.ts", // Manual sound tests print step-by-step results.
      "src/screenshot-mode/announceScreenshotReady.ts", // The capture runner reads the ready line.
      "src/screenshot-mode/router.ts", // Capture routing reports progress to the runner.
      "src/screenshot-mode/ScreenshotModeWrapper.tsx", // Capture setup reports failures to the runner.
      "src/components/athkar/useAthkarScreenshotSeed.ts", // Fixture failures surface in capture output.
      "src/components/quran/engine/DevEnginePageBody.tsx", // The dev benchmark emits machine-readable timings.
      "src/components/ui/pane-pair/index.tsx", // The dev layout assertion reports measured widths.
    ],
    rules: { "no-console": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx,js,jsx}"],
    ignores: [
      "src/services/audio/audioEngine.ts",
      "src/services/audio/__tests__/audioEngine.test.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: AUDIO_LIBRARY_PATHS, patterns: AUDIO_LIBRARY_PATTERNS },
      ],
    },
  },
  {
    // A later entry replaces the rule's options, so routes restate the audio restriction.
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/**/__tests__/**", ...OPAQUE_GROUND_ROUTES],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: AUDIO_LIBRARY_PATHS,
          patterns: [
            ...AUDIO_LIBRARY_PATTERNS,
            {
              // The alias or a relative path, with or without /index.
              regex: "(^@/|/)components/ui/background(/index)?$",
              message: OPAQUE_GROUND_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // bun copies local modules into node_modules, where Metro has no `@/` alias.
    files: ["modules/**/*.{ts,tsx,js,jsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: AUDIO_LIBRARY_PATHS,
          patterns: [
            { group: ["@/*"], message: LOCAL_MODULE_ALIAS_MESSAGE },
            ...AUDIO_LIBRARY_PATTERNS,
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...["ImportExpression", "CallExpression[callee.name='require']"].flatMap((call) => [
          { selector: `${call} > Literal[value=/^@\\//]`, message: LOCAL_MODULE_ALIAS_MESSAGE },
          {
            selector: `${call} > TemplateLiteral > TemplateElement:first-child[value.raw=/^@\\//]`,
            message: LOCAL_MODULE_ALIAS_MESSAGE,
          },
        ]),
      ],
    },
  },
]);
