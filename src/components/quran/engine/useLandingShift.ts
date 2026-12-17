import type { PageApi, QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, type RefObject } from "react";

import { AppLogger } from "@/utils/appLogger";
import { landingShift } from "@/utils/continuousPage";
import type { AyahRow } from "@/utils/ayahElements";
import type { AyahRef } from "@/utils/mushafAddress";

const log = AppLogger.create("quran-engine");

type ShiftApi = Pick<PageApi, "ayahs" | "surahHeadersView" | "wordBoundsView">;

// The words of one row, in view points.
const rowBoxes = (api: ShiftApi, row: AyahRow | undefined) =>
  Promise.all(
    Array.from({ length: row?.nWords ?? 0 }, (_, i) =>
      api.wordBoundsView((row?.firstWord ?? 0) + i)
    )
  );

const readShift = async (api: ShiftApi, ayah: AyahRef): Promise<number | null> => {
  const [ayahs, headers] = await Promise.all([api.ayahs(), api.surahHeadersView()]);
  const rows = [...ayahs].sort((a, b) => a.firstWord - b.firstWord);
  const own = rows.find((row) => row.surah === ayah.surah && row.ayah === ayah.ayah);
  if (!own) return null;
  const [ayahLine, firstLine] = await Promise.all([rowBoxes(api, own), rowBoxes(api, rows[0])]);
  return landingShift({
    ayah,
    ayahLine,
    firstLine,
    headers: headers.map(({ surah, x0, y0, x1, y1 }) => ({ surah, box: { x0, y0, x1, y1 } })),
  });
};

// Once the page is laid out, reports how far `ayah`'s first line sits below
// the page's first line; null when the page cannot place it.
export const useLandingShift = ({
  viewRef,
  page,
  loadedPage,
  ayah,
  onShift,
}: {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  loadedPage: number | null;
  ayah: AyahRef | null;
  onShift?: (shift: number | null) => void;
}) => {
  useEffect(() => {
    const api = viewRef.current;
    if (!ayah || !onShift || loadedPage !== page || !api) return;
    let live = true;
    readShift(api, ayah)
      .then((shift) => live && onShift(shift))
      .catch((error: unknown) => {
        log.w(
          "Landing",
          `No line for ${ayah.surah}:${ayah.ayah} on page ${page}: ${String(error)}`
        );
        if (live) onShift(null);
      });
    return () => {
      live = false;
    };
  }, [viewRef, page, loadedPage, ayah, onShift]);
};
