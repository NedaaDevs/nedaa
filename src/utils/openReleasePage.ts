import { Linking } from "react-native";

import { AppLogger } from "@/utils/appLogger";
import { isReleasePage } from "@/utils/updateRules";

const log = AppLogger.create("app");

/** Opens a release page in the browser; any other address is left alone. */
export const openReleasePage = async (url: string): Promise<void> => {
  if (!isReleasePage(url)) return;
  await Linking.openURL(url).catch((error: unknown) =>
    log.e("UpdateCheck", "Release page failed to open", error)
  );
};
