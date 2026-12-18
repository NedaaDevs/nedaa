/* global jest */
// jest-expo's RNGestureHandlerModule stub lacks Gesture Handler 3's methods.
import "react-native-gesture-handler/jestSetup";

// The Tamagui babel plugin, run in this worker, leaves these set; while set, Tamagui
// binds no media listeners, so `$expanded` never matches.
delete process.env.IS_STATIC;
delete process.env.TAMAGUI_IS_SERVER;

// jest's own window is 750 x 1334, an expanded window; each test file starts on a
// phone. Only the size changes: the preset's scale and font scale stay.
const { Dimensions } = require("react-native");
const { PHONE } = require("./src/test-helpers/windowSizes");
Dimensions.set({
  window: { ...Dimensions.get("window"), ...PHONE },
  screen: { ...Dimensions.get("screen"), ...PHONE },
});

// The Tamagui animation driver reaches moti -> reanimated -> react-native-worklets,
// whose native module is absent under jest. Tests assert layout and accessibility,
// not motion, so the driver is stubbed rather than the whole chain mocked.
jest.mock("@tamagui/animations-moti", () => ({
  createAnimations: (animations) => animations,
}));

// App code calls react-native-worklets for one thing: a hop back to the JS
// thread, which runs the call in place here. A suite may mock it again.
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn, ...args) => fn(...args),
}));

// jest-expo's stub would read as Expo Go, which the app never runs in.
jest.mock("expo/src/environment/ExpoGo", () => ({
  isRunningInExpoGo: () => false,
  getExpoGoProjectConfig: () => null,
}));

// The persisted stores write through expo-sqlite's kv-store, a native module absent
// under jest. A suite that needs stored values mocks it again in its own file.
jest.mock("expo-sqlite/kv-store", () => {
  const storage = () => ({
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
    // The debug-mode store reads synchronously, so it hydrates before a log line.
    getItemSync: jest.fn(() => null),
    setItemSync: jest.fn(),
    removeItemSync: jest.fn(),
  });
  // A store with its own database file builds a SQLiteStorage.
  return { __esModule: true, default: storage(), SQLiteStorage: jest.fn(storage) };
});

// jest-expo's native-module stub reads as Liquid Glass being there, so every float
// material would draw glass. jest is no iOS 26 device; a suite that tests the glass
// mocks it again in its own file.
jest.mock("expo-glass-effect", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    GlassView: (props) => createElement(View, props),
    GlassContainer: (props) => createElement(View, props),
    isLiquidGlassAvailable: () => false,
    isGlassEffectAPIAvailable: () => false,
  };
});

// The native image picker is absent under Jest.
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }), {
  virtual: true,
});
