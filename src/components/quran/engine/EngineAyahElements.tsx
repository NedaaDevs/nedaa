import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type AccessibilityActionEvent } from "react-native";

import { PAGE_PRESS, type PagePress } from "@/components/quran/engine/sheet/pagePress";
import type { SpokenElement } from "@/components/quran/engine/useAyahElements";
import { SURAH_NAMES } from "@/constants/Quran";
import { BASMALA_TYPED } from "@/constants/HisnVerses";
import { AppLocale } from "@/enums/app";
import { AYAH_ELEMENT_KIND } from "@/utils/ayahElements";
import type { AyahRef } from "@/utils/mushafAddress";
import { headerSurahLabel } from "@/utils/surahName";

// The language the Quran text and its Arabic reference are spoken in.
const QURAN_SPEECH = AppLocale.AR;
/** The action that opens an element's sheet, as a double tap does. */
export const ACTIVATE = "activate";
const ACTIVATE_ACTIONS = [{ name: ACTIVATE }];
/** The action on a covered ayah that shows the next hidden word. */
export const SHOW_NEXT_WORD = "showNextWord";

export const AYAH_ELEMENTS = "engine-ayah-elements";

type Spoken = {
  label: string;
  value?: string;
  hint?: string;
  language?: string;
  header?: boolean;
  press?: PagePress;
  // An ayah Hide ayahs still covers: its reference only, no sheet.
  covered?: boolean;
};

// What one element says, and what its activation opens.
const useSpoken = () => {
  const { t } = useTranslation();
  // The reference in Arabic, as the voice that reads the ayah speaks it.
  return useCallback(
    (e: SpokenElement, covered: boolean, held: boolean): Spoken => {
      if (e.kind === AYAH_ELEMENT_KIND.SURAH) {
        const press: PagePress = { kind: PAGE_PRESS.SURAH, surah: e.surah };
        return { label: headerSurahLabel(e.surah), header: true, press };
      }
      if (e.kind === AYAH_ELEMENT_KIND.BASMALAH) {
        return { label: BASMALA_TYPED, language: QURAN_SPEECH };
      }
      const value = t("a11y.quran.ayahText", {
        lng: QURAN_SPEECH,
        surah: SURAH_NAMES[e.surah],
        ayah: String(e.ayah),
      });
      if (covered) return { label: value, language: QURAN_SPEECH, covered };
      const text = { label: e.text || value, value: e.text ? value : undefined };
      // Its sheet would show the words still hidden on another page.
      if (held) return { ...text, language: QURAN_SPEECH };
      const press: PagePress = { kind: PAGE_PRESS.AYAH, surah: e.surah, ayah: e.ayah, word: null };
      return { ...text, hint: t("a11y.quran.ayahElementHint"), language: QURAN_SPEECH, press };
    },
    [t]
  );
};

type EngineAyahElementsProps = {
  elements: readonly SpokenElement[];
  // Opens an ayah's sheet, or a surah's, as a long-press does; none, no sheet.
  onOpen?: (press: PagePress) => void;
  nativeID?: string;
  // Whether Hide ayahs covers an ayah here, whether any of its words is still
  // hidden, and the step that shows the next word.
  covered?: (ref: AyahRef) => boolean;
  ayahHidden?: (ref: AyahRef) => boolean;
  onNextWord?: () => void;
};

// A screen reader's elements over a page, one per surah name, basmalah and
// ayah, in Mushaf order. Each sits over its ink and takes no touch.
const EngineAyahElements = ({
  elements,
  onOpen,
  nativeID,
  covered,
  ayahHidden,
  onNextWord,
}: EngineAyahElementsProps) => {
  const { t } = useTranslation();
  const spoken = useSpoken();
  const nextWordActions = useMemo(
    () => [{ name: SHOW_NEXT_WORD, label: t("a11y.quran.showNextWord") }],
    [t]
  );
  const views = useMemo(
    () =>
      elements.map((e) => {
        const isAyah = e.kind === AYAH_ELEMENT_KIND.AYAH;
        const hidden = isAyah && (covered?.(e) ?? false);
        const held = isAyah && (ayahHidden?.(e) ?? false);
        const spokenAs = spoken(e, hidden, held);
        const { label, value, hint, language, header } = spokenAs;
        const press = onOpen ? spokenAs.press : undefined;
        const reveals = spokenAs.covered && onNextWord;
        const actions = reveals ? nextWordActions : press ? ACTIVATE_ACTIONS : undefined;
        const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
          if (reveals && nativeEvent.actionName === SHOW_NEXT_WORD) onNextWord();
          if (press && nativeEvent.actionName === ACTIVATE) onOpen?.(press);
        };
        return (
          <View
            key={e.id}
            nativeID={e.id}
            testID={e.id}
            style={[
              styles.element,
              { left: e.frame.x, top: e.frame.y, width: e.frame.w, height: e.frame.h },
            ]}
            accessible
            accessibilityRole={header ? "header" : "text"}
            accessibilityLabel={label}
            accessibilityValue={value ? { text: value } : undefined}
            accessibilityHint={press ? hint : undefined}
            accessibilityLanguage={language}
            accessibilityActions={actions}
            onAccessibilityAction={actions ? onAction : undefined}
          />
        );
      }),
    [elements, onOpen, spoken, covered, ayahHidden, onNextWord, nextWordActions]
  );
  if (!elements.length) return null;
  return (
    <View
      testID={AYAH_ELEMENTS}
      nativeID={nativeID}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      experimental_accessibilityOrder={elements.map((e) => e.id)}>
      {views}
    </View>
  );
};

const styles = StyleSheet.create({ element: { position: "absolute" } });

export default EngineAyahElements;
