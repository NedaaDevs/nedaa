import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react-native";

import { ButtonPair } from "@/components/ui/button-pair";
import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { NOTICE_LINE, NoticeCard } from "@/components/ui/notice-card";
import { useScreenLive } from "@/hooks/useScreenLive";
import { checkForUpdateIfDue } from "@/services/updateCheck";
import { useUpdateToShow } from "@/hooks/useUpdateToShow";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { onForeground } from "@/utils/appForeground";
import { openReleasePage } from "@/utils/openReleasePage";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";

const Notice = () => {
  const { t } = useTranslation();
  const live = useScreenLive();
  const latest = useUpdateToShow();
  const dismiss = useUpdateCheckStore((state) => state.dismiss);

  useEffect(() => {
    if (!live) return;
    void checkForUpdateIfDue();
    const returns = onForeground(() => void checkForUpdateIfDue());
    return () => returns.remove();
  }, [live]);

  if (!latest) return null;

  return (
    <NoticeCard
      icon={Download}
      tone={ICON_TILE_TONE.ACCENT}
      title={t("updateCheck.available", { version: latest.version })}
      lines={[{ text: t("updateCheck.availableBody"), kind: NOTICE_LINE.BODY }]}>
      <ButtonPair
        primary={{
          label: t("updateCheck.openPage"),
          hint: t("a11y.opensInBrowser"),
          onPress: () => void openReleasePage(latest.url),
        }}
        secondary={{ label: t("updateCheck.skip"), onPress: () => dismiss(latest.version) }}
      />
    </NoticeCard>
  );
};

/** A newer release, resting on Today until it is dismissed or installed. */
export const UpdateNotice = () => {
  const [offered] = useState(offersUpdateCheck);
  return offered ? <Notice /> : null;
};
