import { DECORATION, type Hit, type QvpPageViewHandle } from "@quran.ws/qvp-react-native";

import { decorationOf } from "@/components/quran/engine/decorationOf";
import { AppLogger } from "@/utils/appLogger";
import type { TextAnchor } from "@/utils/textAnchor";

const log = AppLogger.create("quran-engine");

// A finger's place on the page, and how far down the screen it is.
export type Finger = { x: number; y: number; absoluteY: number };

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

// An end mark or a surah's name holds no word: a word of its own stands in,
// not the one nearest it, which may be the next ayah's.
const wordOf = async (view: QvpPageViewHandle, hit: Hit) => {
  const drawn = await decorationOf(view, hit);
  if (!drawn) return hit.word >= 0 ? view.word(hit.word) : null;
  const words = (await view.words()).filter((word) => word.surah === drawn.surah);
  if (drawn.decoration !== DECORATION.AYAH_MARK) return words[0] ?? null;
  return words.filter((word) => word.ayah === drawn.ayah).at(-1) ?? null;
};

/** The word nearest the middle of the fingers on a page; null where it has none. */
export const textAnchorUnder = async (
  view: QvpPageViewHandle | null,
  page: number,
  fingers: readonly Finger[]
): Promise<TextAnchor | null> => {
  if (!view || fingers.length === 0) return null;
  const x = mean(fingers.map((finger) => finger.x));
  const y = mean(fingers.map((finger) => finger.y));
  try {
    // No bound: fingers in a margin or between lines still name a word.
    const hit = await view.hitTestView(x, y, { maxDistance: 0 });
    const word = hit && (await wordOf(view, hit));
    if (!word) return null;
    const { surah, ayah, word: index } = word;
    return { page, ayah: { surah, ayah }, index, y: mean(fingers.map((f) => f.absoluteY)) };
  } catch (error) {
    log.w("Large", `No word under the fingers on page ${page}: ${String(error)}`);
    return null;
  }
};
