import { errorText } from "@/utils/errorText";

/** A thrown value as an Error, for the logger. */
export const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(errorText(error));
