import { useEffect, type RefObject } from "react";
import type { HostInstance, ViewInstance } from "react-native";

import { PrayerDetailBody } from "@/components/prayer-detail/PrayerDetailBody";
import { ActionsheetTitleTarget } from "@/components/ui/actionsheet";
import { VStack } from "@/components/ui/vstack";
import type { PrayerId } from "@/constants/Prayer";
import { focusOn } from "@/utils/accessibilityFocus";

type Props = {
  prayerId: PrayerId;
  onClose: () => void;
  /** Holds the prayer's name, where reader focus lands as they open. */
  titleRef: RefObject<ViewInstance | null>;
  /** A leaving sheet moves reader focus here, so the pane does not. */
  handedOver: boolean;
  /** The card that opened them; reader focus returns there on close. */
  finalFocusRef: RefObject<HostInstance | null>;
};

/** One prayer's alerts and details in place, on the sheet's own ground. */
export const PrayerDetailPane = ({
  prayerId,
  onClose,
  titleRef,
  handedOver,
  finalFocusRef,
}: Props) => {
  // Reader focus moves to the prayer's name each time a prayer opens here.
  useEffect(() => {
    if (!handedOver) focusOn(titleRef.current);
  }, [prayerId, handedOver, titleRef]);
  const close = () => {
    onClose();
    focusOn(finalFocusRef.current);
  };

  return (
    <ActionsheetTitleTarget value={titleRef}>
      <VStack
        backgroundColor="$raised"
        borderRadius="$sheet"
        paddingHorizontal="$screen"
        paddingVertical="$5">
        {/* Keyed by prayer, so each one starts afresh as it does in the sheet. */}
        <PrayerDetailBody key={prayerId} prayerId={prayerId} onClose={close} />
      </VStack>
    </ActionsheetTitleTarget>
  );
};
