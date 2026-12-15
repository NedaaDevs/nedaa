import { RecitationFollowLevel } from "@/enums/quranReader";

// Word follow needs word timings; without them it follows the verse.
export const availableFollowLevel = (
  level: RecitationFollowLevel,
  hasTimings: boolean
): RecitationFollowLevel =>
  level === RecitationFollowLevel.WORD && !hasTimings ? RecitationFollowLevel.VERSE : level;
