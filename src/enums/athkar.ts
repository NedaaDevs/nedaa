/** What a reset of a finished session does with its finish and the day's credit. */
export const RESET_FINISH = {
  KEEP: "keep",
  GIVE_BACK: "give_back",
} as const;

export type ResetFinish = (typeof RESET_FINISH)[keyof typeof RESET_FINISH];
