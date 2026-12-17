import { useState, type RefObject } from "react";
import type { HostInstance } from "react-native";

import { PrayerDetailBody } from "@/components/prayer-detail/PrayerDetailBody";
import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import type { PrayerId } from "@/constants/Prayer";
import { SimulatedClockContext, useClockOverride } from "@/hooks/useTodayClock";

type Props = {
  /** The prayer to show; none closes the sheet. */
  prayerId?: PrayerId;
  onClose: () => void;
  finalFocusRef?: RefObject<HostInstance | null>;
};

type Opening = {
  /** The prayer last passed in, open or not. */
  requested?: PrayerId;
  /** The prayer the body shows; it stays while the sheet slides away. */
  shown?: PrayerId;
  /** Counts openings, so each one starts the body afresh. */
  count: number;
};

/** One prayer's alerts and details, opened from its card on Today. */
export const PrayerDetailSheet = ({ prayerId, onClose, finalFocusRef }: Props) => {
  // gorhom renders the body in a portal, outside Today's simulated clock.
  const clock = useClockOverride();
  const [opening, setOpening] = useState<Opening>({ count: 0 });
  if (prayerId !== opening.requested) {
    setOpening({
      requested: prayerId,
      shown: prayerId ?? opening.shown,
      count: prayerId === undefined ? opening.count : opening.count + 1,
    });
  }

  return (
    <Actionsheet
      isOpen={prayerId !== undefined}
      onClose={onClose}
      fitContent
      hasCloseButton
      finalFocusRef={finalFocusRef}>
      <ActionsheetContent>
        <SimulatedClockContext value={clock}>
          {opening.shown ? (
            <PrayerDetailBody key={opening.count} prayerId={opening.shown} onClose={onClose} />
          ) : null}
        </SimulatedClockContext>
      </ActionsheetContent>
    </Actionsheet>
  );
};
