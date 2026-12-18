// The app suite runs on the jest.setup.js mocks. The library suite runs
// gorhom's real bottom sheet on reanimated's JS implementation, unmocked.
const base = {
  preset: "jest-expo",
  moduleNameMapper: {
    "^lucide-react-native$":
      "<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js",
  },
  // Session worktrees hold copies of every package and test.
  modulePathIgnorePatterns: ["<rootDir>/\\.claude/"],
  transformIgnorePatterns: [
    "/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|standard-navigation|tamagui|@tamagui|react-native-svg|@gorhom|moti|react-native-reanimated|react-native-worklets|yoga-layout))",
    "/node_modules/react-native-reanimated/plugin/",
    "/node_modules/@react-native/babel-preset/",
  ],
};

// One suffix marks a library test, in any extension jest runs.
const LIBRARY_TEST = "\\.library\\.test\\.[jt]sx?$";

module.exports = {
  projects: [
    {
      ...base,
      displayName: "app",
      setupFiles: ["<rootDir>/jest.setup.js"],
      setupFilesAfterEnv: ["<rootDir>/jest.afterEnv.js"],
      testPathIgnorePatterns: ["/node_modules/", "/scripts/", "/fixtures/", LIBRARY_TEST],
    },
    {
      ...base,
      displayName: "library",
      setupFiles: ["react-native-gesture-handler/jestSetup"],
      testRegex: LIBRARY_TEST,
      testPathIgnorePatterns: ["/node_modules/"],
      resolver: "react-native-reanimated/jest/resolver",
    },
  ],
};
