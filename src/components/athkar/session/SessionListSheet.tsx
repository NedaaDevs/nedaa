import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import {
  SessionList,
  SessionListTitle,
  SESSION_LIST_LEAD_ROWS,
  SESSION_LIST_ROW_MIN_HEIGHT,
  type SessionListProps,
} from "@/components/athkar/session/SessionList";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";

/** The sheet's one detent, as a share of the screen's height. */
const SNAP = [76];

type Props = Omit<SessionListProps, "onCurrentLayout"> & {
  open: boolean;
  title: string;
  onClose: () => void;
};

/** The session's dhikr in order; a press on one moves the reader there. */
export const SessionListSheet = ({ open, title, items, counts, index, onJump, onClose }: Props) => {
  const [currentTop, setCurrentTop] = useState<number>();
  if (!open && currentTop !== undefined) setCurrentTop(undefined);

  // The row's place within the list; the header above it adds to the lead.
  const showCurrent = ({ nativeEvent }: LayoutChangeEvent) => {
    const lead = SESSION_LIST_LEAD_ROWS * SESSION_LIST_ROW_MIN_HEIGHT;
    const top = Math.max(0, nativeEvent.layout.y - lead);
    setCurrentTop((at) => at ?? top);
  };

  return (
    <Actionsheet isOpen={open} onClose={onClose} snapPoints={SNAP}>
      <ActionsheetContent openAt={currentTop}>
        <VStack gap="$2">
          <HStack alignItems="center" justifyContent="space-between" gap="$3">
            <ActionsheetTitle>
              <SessionListTitle title={title} />
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <SessionList
            items={items}
            counts={counts}
            index={index}
            onJump={
              onJump &&
              ((i) => {
                onJump(i);
                onClose();
              })
            }
            onCurrentLayout={open && currentTop === undefined ? showCurrent : undefined}
          />
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
