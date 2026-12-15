import { DECORATION, type Hit, type QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { use, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { AccessibilityActionEvent } from "react-native";
import { useLongPressGesture } from "react-native-gesture-handler";

import { TouchScrolledContext } from "@/components/quran/engine/TouchScrolledContext";
import { PAGE_PRESS, type PagePress } from "@/components/quran/engine/sheet/pagePress";
import { AYAH_ACTION, AYAH_PRESS_MS, ENGINE_WORD_FORM } from "@/constants/QuranEngine";
import type { QuranThemeType } from "@/enums/quran";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { useHighlightStore } from "@/stores/quranHighlights";
import { pageHighlights } from "@/utils/engineHighlights";
import { AppLogger } from "@/utils/appLogger";
import { parseKey, type AyahRef } from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

// One id per page: a pager mounts its neighbours too.
export const ayahPressId = (page: number) => `engine-ayah-press-${page}`;

// How far from ink a press still names a word, as the engine's own example.
const PRESS_HIT = { maxDistance: 6 };

const log = AppLogger.create("quran-engine");

// The decoration a hit landed on; both native sides send -1 for none.
const decorationOf = async (api: QvpPageViewHandle, hit: Hit) => {
  if (hit.decoration < 0) return null;
  const decorations = await api.decorations();
  return decorations.find((d) => d.index === hit.decoration) ?? null;
};

// The press under a point of the view, or null where it finds no ayah.
const pressAt = async (api: QvpPageViewHandle, x: number, y: number): Promise<PagePress | null> => {
  const hit = await api.hitTestView(x, y, PRESS_HIT);
  if (!hit) return null;
  // A band wins over the ayah a gap-aware hit names beside it.
  const decoration = await decorationOf(api, hit);
  if (decoration?.decoration === DECORATION.SURAH_NAME) {
    return { kind: PAGE_PRESS.SURAH, surah: decoration.surah };
  }
  if (hit.ayahKey) {
    const onWord = hit.isExact && hit.wordKey !== null;
    const form = onWord ? await api.wordForm(hit.word, ENGINE_WORD_FORM.RASM_UTHMANI) : "";
    return { kind: PAGE_PRESS.AYAH, ...parseKey(hit.ayahKey), word: form || null };
  }
  // An end mark names its ayah through the decoration, not the hit.
  if (decoration?.decoration === DECORATION.AYAH_MARK) {
    return { kind: PAGE_PRESS.AYAH, surah: decoration.surah, ayah: decoration.ayah, word: null };
  }
  return null;
};

// A long-press on an engine page: what it found, and the bands it paints.
// Off where nothing would open, so a press never leaves a band behind.
export const useAyahPress = ({
  page,
  viewRef,
  quranTheme,
  enabled,
  active = true,
  hidden,
  arriving,
}: {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  quranTheme: QuranThemeType;
  enabled: boolean;
  // The page in hand; a page turned away drops the press it was asked.
  active?: boolean;
  // Whether Hide ayahs still hides a word of the ayah; such an ayah opens
  // no sheet.
  hidden?: (ref: AyahRef) => boolean;
  // Whether the press's touch went down aimed at bars still arriving.
  arriving?: () => boolean;
}) => {
  const { t } = useTranslation();
  // Each press is numbered: a sheet's close clears only the press it opened
  // for, never one that replaced it while that sheet slid out.
  const [held, setHeld] = useState<{ n: number; press: PagePress } | null>(null);
  const pressed = useRef(0);
  const setPress = useCallback((press: PagePress) => setHeld({ n: ++pressed.current, press }), []);
  const press = held?.press ?? null;
  const highlights = useHighlightStore((s) => s.highlights);
  const touchScrolled = use(TouchScrolledContext);
  // Hit tests resolve out of order; only the latest press may open.
  const latest = useRef(0);
  useEffect(() => {
    if (!active) latest.current++;
  }, [active]);
  // Read when a press lands, which may come after the words it names change.
  const hiding = useRef(hidden);
  useEffect(() => {
    hiding.current = hidden;
  }, [hidden]);

  const gesture = useLongPressGesture({
    testID: ayahPressId(page),
    enabled,
    minDuration: AYAH_PRESS_MS,
    runOnJS: true,
    // Judged as it lands: by then the page has heard its touch's down, and a
    // scroller has said whether this touch scrolled it.
    onActivate: ({ x, y }) => {
      const api = viewRef.current;
      if (!api || arriving?.() || touchScrolled?.get()) return;
      const asked = ++latest.current;
      pressAt(api, x, y)
        .then((found) => {
          if (!found || asked !== latest.current) return;
          // Its sheet would show the hidden text, so the press opens nothing.
          if (found.kind === PAGE_PRESS.AYAH && hiding.current?.(found)) return;
          setPress(found);
        })
        .catch((error: unknown) => log.w("Press", `No hit on page ${page}: ${String(error)}`));
    },
  });

  const selected = press?.kind === PAGE_PRESS.AYAH ? press : null;
  const index = getEnginePageIndex();
  const bands = index ? pageHighlights({ page, highlights, selected, index, quranTheme }) : [];

  // A long-press has no screen-reader form, so each ayah is an action too.
  const ayahs = enabled && index ? index.ayahsOn(page) : [];
  const accessibilityActions = ayahs.length
    ? ayahs.map(({ surah, ayah }) => ({
        name: `${AYAH_ACTION}${surah}:${ayah}`,
        label: t("a11y.quran.ayahText", {
          surah: localizedSurahName(surah),
          ayah: formatNumberToLocale(String(ayah)),
        }),
      }))
    : undefined;
  const accessibilityHint = ayahs.length ? t("a11y.quran.pageAyahsHint") : undefined;
  // A press made without a touch, by a screen reader; stable across renders.
  // An ayah with a hidden word opens nothing, as a long-press does.
  const open = useCallback(
    (found: PagePress) => {
      if (found.kind === PAGE_PRESS.AYAH && hiding.current?.(found)) return;
      latest.current++;
      setPress(found);
    },
    [setPress]
  );
  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (!nativeEvent.actionName.startsWith(AYAH_ACTION)) return;
    const ref = parseKey(nativeEvent.actionName.slice(AYAH_ACTION.length));
    open({ kind: PAGE_PRESS.AYAH, ...ref, word: null });
  };

  const n = held?.n;
  return {
    gesture,
    bands,
    press,
    // Keys the press's sheet, so a new press draws a new sheet.
    pressKey: n,
    close: () => setHeld((was) => (was?.n === n ? null : was)),
    open,
    accessibilityActions,
    accessibilityHint,
    onAccessibilityAction,
  };
};
