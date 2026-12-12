import { StyleSheet } from "react-native";
import { act, screen } from "@testing-library/react-native";

import { CARDINAL, CARDINALS, CompassDial, LETTER_SIZE } from "@/components/compass/CompassDial";
import { TEXT_END_ROOM } from "@/components/ui/text";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize, type TextSizeValue } from "@/enums/app";
import { QiblaGuidanceKind } from "@/enums/compass";
import ar from "@/localization/locales/ar.json";
import en from "@/localization/locales/en.json";
import ms from "@/localization/locales/ms.json";
import ur from "@/localization/locales/ur.json";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";
import { QIBLA_DIAL_MAX_SIZE, QIBLA_DIAL_MIN_SIZE } from "@/utils/qiblaDialGeometry";

// Text reads the platform once, at load; this file runs as Android.
jest.mock("react-native", () => {
  const native = jest.requireActual("react-native");
  const { PlatformType } = jest.requireActual("@/enums/app");
  native.Platform.OS = PlatformType.ANDROID;
  return native;
});
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("moti", () => {
  const { View } = jest.requireActual("react-native");
  return { MotiView: View };
});

const LOCALES: Record<string, Record<string, unknown>> = { en, ar, ms, ur };

/** A flat locale key's text. */
const word = (locale: string, key: string) => LOCALES[locale][key] as string;
const DIAL_SIZES = [QIBLA_DIAL_MIN_SIZE, QIBLA_DIAL_MAX_SIZE.COMPACT, QIBLA_DIAL_MAX_SIZE.EXPANDED];
const TEXT_SIZES = Object.values(TextSize) as TextSizeValue[];
const VIEWBOX = 300;
const FLOOR = sizeValuesOf("xs").fontSize ?? 0;

const wordsOf = (locale: string) =>
  CARDINALS.map(({ key }) => word(locale, `compass.directions.${key}`));

const renderDial = (locale: string, size: number) =>
  renderWithTheme(
    <CompassDial
      size={size}
      heading={152}
      qiblaDirection={141}
      guidance={{ kind: QiblaGuidanceKind.ALIGNED }}
      wedgeHalfWidth={8}
      reduceMotion
      accessibilityLabel="dial"
      translateDirection={(key) => word(locale, key)}
      headingDirection="SE"
    />
  );

const styleOf = (word: string) =>
  StyleSheet.flatten(screen.getByText(word, { includeHiddenElements: true }).props.style);

afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

describe("CompassDial words on Android", () => {
  it("centres each word on its place, with no end room", async () => {
    await renderDial("ar", QIBLA_DIAL_MAX_SIZE.COMPACT);
    for (const word of wordsOf("ar")) {
      expect(styleOf(word).paddingEnd ?? 0).not.toBe(TEXT_END_ROOM);
    }
  });

  // The words are part of the drawing: at every text size they keep the
  // dial's own scale, so none outgrows the north word's drawn size.
  it.each(Object.keys(LOCALES))("keeps the %s words at the dial's scale", async (locale) => {
    for (const size of DIAL_SIZES) {
      const scale = size / VIEWBOX;
      for (const textSize of TEXT_SIZES) {
        await act(async () => usePreferencesStore.setState({ textSize }));
        const { unmount } = await renderDial(locale, size);
        wordsOf(locale).forEach((word, index) => {
          const north = CARDINALS[index].key === CARDINAL.N;
          const drawn = north ? LETTER_SIZE.NORTH : LETTER_SIZE.OTHER;
          const fontSize = styleOf(word).fontSize as number;
          expect(fontSize).toBeCloseTo(Math.max(drawn * scale, FLOOR));
          expect(fontSize / scale).toBeLessThanOrEqual(LETTER_SIZE.NORTH + 0.01);
        });
        await act(async () => unmount());
      }
    }
    expect(TEXT_SIZE_MULTIPLIERS[TextSize.MAX]).toBeGreaterThan(1);
  });
});
