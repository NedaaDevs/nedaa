import { useState } from "react";

import type { SessionDonePage } from "@/components/athkar/session/SessionDone";
import { RATING_MOMENT } from "@/constants/FeedbackPrompts";
import type { AthkarSession } from "@/hooks/useAthkarSession";
import { useRatingOnLeave } from "@/hooks/useRatingOnLeave";
import { useDebugModeStore } from "@/stores/debugMode";

type Options = {
  session: AthkarSession;
  /** The session ended here, in front of the person. */
  finishedHere: boolean;
  /** The day's own session; a collection's end is no rating moment. */
  daily: boolean;
  path: string;
  /** Closes the screen; absent where Done folds the page to the card. */
  onClose?: () => void;
};

/** The finished session's page, until Done folds it to the card. */
export const useSessionDonePage = ({ session, finishedHere, daily, path, onClose }: Options) => {
  const enabled = useDebugModeStore((state) => state.isEnabled);
  const [folded, setFolded] = useState(false);
  if (folded && !finishedHere) setFolded(false);
  const shown = enabled && finishedHere && !folded;
  const { fold, cancel } = useRatingOnLeave({
    armed: shown && daily,
    moment: RATING_MOMENT.ATHKAR,
    path,
  });

  const onDone = () => {
    if (onClose) {
      onClose();
      return;
    }
    fold();
    setFolded(true);
  };
  const { undoLast } = session;
  const undo =
    undoLast &&
    (() => {
      cancel();
      undoLast();
    });
  const page: SessionDonePage | undefined = shown
    ? { read: session.items.length, onDone }
    : undefined;
  return { page, folded, undo };
};
