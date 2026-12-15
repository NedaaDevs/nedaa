import { Share } from "react-native";

import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran");

type AyahShareParts = { text: string; surahName: string; ayahRef: string };

// An ayah as plain text: its words, then the surah's name and the ayah's ref.
export const ayahShareText = ({ text, surahName, ayahRef }: AyahShareParts): string =>
  `${text}\n${surahName} ${ayahRef}`;

// Opens the system share sheet with the text; true once the reader shares it.
export const shareAyahText = async (body: string): Promise<boolean> => {
  try {
    const result = await Share.share({ message: body });
    return result.action === Share.sharedAction;
  } catch (error) {
    log.w("Share", `Ayah text not shared: ${String(error)}`);
    return false;
  }
};
