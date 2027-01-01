import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Section } from "@/components/ui/section";
import { SwitchGroup } from "@/components/ui/switch-group";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { UPDATE_RESULT } from "@/constants/UpdateCheck";
import { useHaptic } from "@/hooks/useHaptic";
import { useNewerRelease } from "@/hooks/useNewerRelease";
import { useScreenLive } from "@/hooks/useScreenLive";
import { checkForUpdate, type UpdateResult } from "@/services/updateCheck";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { openReleasePage } from "@/utils/openReleasePage";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";

const resultText = (result: UpdateResult, t: TFunction): string => {
  switch (result.kind) {
    case UPDATE_RESULT.AVAILABLE:
      return t("updateCheck.available", result.release);
    case UPDATE_RESULT.NO_RELEASE:
      return t("updateCheck.noRelease");
    case UPDATE_RESULT.UP_TO_DATE:
      return t("updateCheck.upToDate");
    case UPDATE_RESULT.OFFLINE:
      return t("updateCheck.offline");
    case UPDATE_RESULT.RATE_LIMITED:
      return t("updateCheck.rateLimited");
    case UPDATE_RESULT.FAILED:
      return t("updateCheck.failed");
    default: {
      const unhandled: never = result;
      return unhandled;
    }
  }
};

const RESULT_TOAST: Record<UpdateResult["kind"], (message: string) => void> = {
  [UPDATE_RESULT.AVAILABLE]: MessageToast.showInfo,
  [UPDATE_RESULT.NO_RELEASE]: MessageToast.showInfo,
  [UPDATE_RESULT.UP_TO_DATE]: MessageToast.showSuccess,
  [UPDATE_RESULT.OFFLINE]: MessageToast.showWarning,
  [UPDATE_RESULT.RATE_LIMITED]: MessageToast.showWarning,
  [UPDATE_RESULT.FAILED]: MessageToast.showError,
};

const Rows = () => {
  const { t } = useTranslation();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const autoCheck = useUpdateCheckStore((state) => state.autoCheck);
  const setAutoCheck = useUpdateCheckStore((state) => state.setAutoCheck);
  const newer = useNewerRelease();
  const [checking, setChecking] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const live = useScreenLive();
  // The toast shows over every screen, so a result is told on this one only.
  const onScreen = useRef(live);
  useEffect(() => {
    onScreen.current = live;
    return () => {
      onScreen.current = false;
    };
  }, [live]);

  // The toast passes; the row keeps the answer while the screen stays open.
  const tell = (result: UpdateResult) => {
    if (!onScreen.current) return;
    const text = resultText(result, t);
    // A newer version has its own row, so the check row does not repeat it.
    setAnswer(result.kind === UPDATE_RESULT.AVAILABLE ? null : text);
    RESULT_TOAST[result.kind](text);
  };

  const check = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await selectionHaptic();
      const result = await checkForUpdate();
      if (result) tell(result);
    } catch {
      tell({ kind: UPDATE_RESULT.FAILED });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Section title={t("updateCheck.section")} kind={SECTION_KIND.LABEL}>
      <ListGroup>
        {newer ? (
          <ListRow
            variant={LIST_ROW_VARIANT.GROUPED}
            title={t("updateCheck.available", newer)}
            status={t("updateCheck.openPage")}
            linkLabel={t("updateCheck.available", newer)}
            hint={t("a11y.opensInBrowser")}
            onPress={() => void openReleasePage(newer.url)}
          />
        ) : null}
        <ListRow
          variant={LIST_ROW_VARIANT.GROUPED}
          title={t("updateCheck.check")}
          status={checking ? t("updateCheck.checking") : (answer ?? t("updateCheck.checkSummary"))}
          wrapStatus
          busy={checking}
          onPress={() => void check()}
        />
        <SwitchGroup
          variant={LIST_ROW_VARIANT.GROUPED}
          label={t("updateCheck.auto")}
          summary={t("updateCheck.autoSummary")}
          value={autoCheck}
          onValueChange={setAutoCheck}
        />
      </ListGroup>
    </Section>
  );
};

/** About's update rows, in an install that looks for its own updates. */
export const UpdateCheckSection = () => {
  const [offered] = useState(offersUpdateCheck);
  return offered ? <Rows /> : null;
};
