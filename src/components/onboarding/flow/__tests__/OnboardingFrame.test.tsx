import { readFileSync } from "fs";
import { join } from "path";
import { ScrollView, StyleSheet, View } from "react-native";
import ts from "typescript";
import { screen, within } from "@testing-library/react-native";

import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { FRAME_MODE, ONBOARDING_PART } from "@/constants/Onboarding";
import { AppDirection, TextSize } from "@/enums/app";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHostRows } from "@/test-helpers/yogaPlacement";

const INSETS = { top: 47, right: 0, bottom: 34, left: 0 };

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => INSETS,
}));

// React Native's own View, so the patched magic tap flag shows on the host.
jest.mock("react-native/Libraries/Components/View/View", () =>
  jest.requireActual("react-native/Libraries/Components/View/View")
);

jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
afterEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));

const noop = () => {};

// The flow draws on the sky like a sky screen, so it pads both of its edges.
it.each(Object.values(FRAME_MODE))("pads the %s frame by the device insets", async (mode) => {
  await renderWithTheme(
    <OnboardingFrame
      mode={mode}
      progress="1 of 6"
      fraction={0}
      canGoBack={false}
      busy={false}
      showPrimary
      primaryLabel="Continue"
      onPrimary={noop}
      onBack={noop}
      onSkip={noop}>
      {null}
    </OnboardingFrame>
  );

  const style = StyleSheet.flatten(screen.getByTestId(ONBOARDING_PART.FRAME).props.style);
  expect(style).toEqual(
    expect.objectContaining({ paddingTop: INSETS.top, paddingBottom: INSETS.bottom })
  );
});

// Only React Native's View raises the flag that Fabric's iOS view reads.
it("carries a magic tap on React Native's own View", async () => {
  await renderWithTheme(
    <OnboardingFrame
      mode={FRAME_MODE.CHROME}
      progress="1 of 6"
      fraction={0}
      canGoBack={false}
      busy={false}
      showPrimary
      primaryLabel="Continue"
      onPrimary={noop}
      onBack={noop}
      onSkip={noop}
      onMagicTap={noop}>
      {null}
    </OnboardingFrame>
  );

  expect(screen.getByTestId(ONBOARDING_PART.FRAME)).toHaveProp("onAccessibilityMagicTap", true);
});

const spinnersIn = (element: ReturnType<typeof screen.getByTestId>) =>
  element.queryAll((node) => node.type === "ActivityIndicator");

describe("the primary", () => {
  const draw = async (own: { primaryBusy?: boolean }) => {
    await renderWithTheme(
      <OnboardingFrame
        mode={FRAME_MODE.CHROME}
        progress="1 of 6"
        fraction={0}
        canGoBack
        busy={false}
        showPrimary
        primaryLabel="Continue"
        onPrimary={noop}
        onBack={noop}
        onSkip={noop}
        {...own}>
        {null}
      </OnboardingFrame>
    );
    return screen.getByTestId(ONBOARDING_PART.CONTINUE);
  };

  it("at work is busy and disabled, at the same width, and holds nothing else", async () => {
    const primary = await draw({ primaryBusy: true });

    expect(primary.props.accessibilityState).toEqual({ busy: true, disabled: true });
    expect(within(primary).getByText("Continue")).toBeOnTheScreen();
    expect(spinnersIn(primary)).toHaveLength(1);
    expect(primary.children).toHaveLength(2);
    // The bar's free space sets the width, whatever the button holds.
    expect(primary).toHaveStyle({ flex: 1 });
    expect(screen.getByTestId(ONBOARDING_PART.BACK)).toBeEnabled();
    expect(screen.getByTestId(ONBOARDING_PART.SKIP)).toBeEnabled();
  });

  it("at work with Reduce Motion on is its label alone, and still busy", async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    const primary = await draw({ primaryBusy: true });

    expect(spinnersIn(primary)).toHaveLength(0);
    expect(primary.children).toHaveLength(1);
    expect(within(primary).getByText("Continue")).toBeOnTheScreen();
    expect(primary.props.accessibilityState).toEqual({ busy: true, disabled: true });
  });

  it("is its label alone when nothing says it is at work", async () => {
    const primary = await draw({});

    expect(primary.props.accessibilityState).toEqual({ disabled: false });
    expect(primary.children).toHaveLength(1);
    expect(spinnersIn(primary)).toHaveLength(0);
  });
});

const FRAME_SOURCE = join(__dirname, "..", "OnboardingFrame.tsx");
const RN = "react-native";
const MAGIC_TAP = "onMagicTap";

/** Each tag that takes `onMagicTap`, and whether react-native supplies it. */
const magicTapHosts = () => {
  const file = ts.createSourceFile(
    FRAME_SOURCE,
    readFileSync(FRAME_SOURCE, "utf8"),
    ts.ScriptTarget.Latest
  );
  const fromRN = new Set<string>();
  const tags: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === RN
    ) {
      const names = node.importClause?.namedBindings;
      if (names && ts.isNamedImports(names)) names.elements.forEach((e) => fromRN.add(e.name.text));
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const takes = node.attributes.properties.some(
        (prop) => ts.isJsxAttribute(prop) && prop.name.getText(file) === MAGIC_TAP
      );
      if (takes) tags.push(node.tagName.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return tags.map((tag) => ({ tag, fromRN: fromRN.has(tag) }));
};

// A Tamagui view can render RCTView directly, past the patched View.js.
it("sets onMagicTap only on a view react-native supplies", () => {
  const hosts = magicTapHosts();

  expect(hosts.length).toBeGreaterThan(0);
  expect(hosts.filter((host) => !host.fromRN)).toEqual([]);
});

describe("in a short or turned window at the largest text", () => {
  const ROOT = "root";
  const turned = (window: { width: number; height: number }) => ({
    width: window.height,
    height: window.width,
  });
  const WINDOW_LIST = [
    turned(WINDOWS.duoInner),
    WINDOWS.duoInnerTurnedKeyboard,
    turned(WINDOWS.ipad11),
    WINDOWS.freeForm,
    WINDOWS.ipadShort,
    WINDOWS.tabletAndroidShort,
  ];

  beforeEach(() => usePreferencesStore.setState({ textSize: TextSize.MAX }));
  afterEach(async () => {
    usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
    await setWindow(PHONE);
  });

  // The step scrolls inside its room; the bars never scroll with it.
  it.each(WINDOW_LIST)("keeps Back and Continue on screen at $width x $height", async (window) => {
    await setWindow(window);
    await renderWithTheme(
      <View testID={ROOT} style={{ height: window.height }}>
        <OnboardingFrame
          mode={FRAME_MODE.CHROME}
          progress="3 of 6"
          fraction={0.5}
          canGoBack
          busy={false}
          showPrimary
          primaryLabel="Continue"
          onPrimary={noop}
          onBack={noop}
          onSkip={noop}>
          <ScrollView>
            <View style={{ height: 3 * window.height }} />
          </ScrollView>
        </OnboardingFrame>
      </View>
    );

    const rows = await layOutHostRows(screen.getByTestId(ROOT), {
      width: window.width,
      direction: AppDirection.LTR,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const bottom = window.height - INSETS.bottom;
    [ONBOARDING_PART.BOTTOM_BAR, ONBOARDING_PART.BACK, ONBOARDING_PART.CONTINUE].forEach((id) => {
      const { top, height } = rows(screen.getByTestId(id));
      expect(top).toBeGreaterThanOrEqual(INSETS.top);
      expect(top + height).toBeLessThanOrEqual(bottom);
    });
    expect(rows(screen.getByTestId(ONBOARDING_PART.BOTTOM_BAR)).top).toBeGreaterThan(
      rows(screen.getByTestId(ONBOARDING_PART.TOP_BAR)).top
    );
  });
});
