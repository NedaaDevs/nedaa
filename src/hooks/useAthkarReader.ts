import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AthkarSession } from "@/hooks/useAthkarSession";
import { useChangeOnly } from "@/hooks/useChangeOnly";
import { COUNT_SURFACE, useCountFeedback } from "@/hooks/useCountFeedback";
import { useCountText, useRatioText } from "@/hooks/useRatioText";
import { COUNT_CHANGE } from "@/utils/countFeedback";

/** What every look's reader says and counts, for the look to draw. */
export type AthkarReader = {
  current: NonNullable<AthkarSession["current"]>;
  count: number;
  target: number;
  /** The count against its target, 0 to 1. */
  fraction: number;
  countText: string;
  targetText: string;
  /** The place as drawn, such as "9 / 18". */
  figures: string;
  /** The place and the count as a screen reader says them. */
  placeLine: string;
  counted: string;
  /** What a press on the count does, or why it does nothing. */
  hint: string;
  /** The line to speak as the count or the place changes. */
  said: string | null;
  /**
   * Counts one repeat, with its haptics. On a finished dhikr it counts nothing
   * and starts the move where moving on is set. A closed count ignores it.
   */
  add: () => void;
  /** Takes back the last repeat, with its haptics. */
  undo: () => void;
};

/** The place and count last drawn, and what was said for them. */
type Heard = { place: number; count: number; said: string | null };

/** The reader's rules every look shares; null while the session has no dhikr. */
export const useAthkarReader = (session: AthkarSession): AthkarReader | null => {
  const { t } = useTranslation();
  const countText = useCountText();
  const ratioText = useRatioText();
  const { current, index, items } = session;
  const place = index ?? 0;
  const feel = useCountFeedback(session.arrivals, COUNT_SURFACE.READER);
  const count = current?.count ?? 0;
  const target = current?.target ?? 0;
  // Spoken as words; a reader says the slash of the drawn figures as a symbol.
  const placeLine = t("athkar.audio.thikrProgress", {
    current: countText(place + 1),
    total: countText(items.length),
  });
  const counted = t("a11y.athkar.cardProgress", {
    current: countText(count),
    total: countText(target),
  });
  const [heard, setHeard] = useState<Heard>({ place, count, said: placeLine });
  if (heard.place !== place) setHeard({ place, count, said: placeLine });
  // A count the audio makes stays unsaid; the recitation is playing.
  else if (heard.count !== count) {
    setHeard({ place, count, said: current?.audioOwnsCount ? null : counted });
  }
  const said = useChangeOnly(heard.said);

  if (!current) return null;

  const hint = current.audioOwnsCount
    ? t("athkar.session.audioCounts")
    : current.done
      ? t("athkar.session.thikrDone")
      : t("athkar.focus.tapToIncrement");

  const add = () => {
    // Finished: the tap starts the move where moving on is set, with no feel.
    const movesOn = current.done && !current.audioOwnsCount && !session.advancePending;
    if (movesOn) return session.add();
    if (!session.canTap) return;
    feel({ kind: COUNT_CHANGE.ADD, by: 1, left: target - count });
    session.add();
  };
  const undo = () => {
    feel({ kind: COUNT_CHANGE.UNDO });
    session.undo();
  };

  return {
    current,
    count,
    target,
    fraction: target > 0 ? count / target : 0,
    countText: countText(count),
    targetText: countText(target),
    figures: ratioText(place + 1, items.length),
    placeLine,
    counted,
    hint,
    said,
    add,
    undo,
  };
};
