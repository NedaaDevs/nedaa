import { useRef } from "react";
import type { ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";

import { AlertActions, CustomAlertsTag } from "@/components/prayer-detail/CustomAlerts";
import { AthanGroup } from "@/components/prayer-detail/AthanGroup";
import { IqamaGroup } from "@/components/prayer-detail/IqamaGroup";
import { PreAthanGroup } from "@/components/prayer-detail/PreAthanGroup";
import { Section } from "@/components/ui/section";
import { StatePanel } from "@/components/ui/state-panel";
import type { PrayerId } from "@/constants/Prayer";
import { SECTION_KIND } from "@/constants/Section";
import { STATE_PANEL_KIND, STATE_PANEL_VARIANT } from "@/constants/StatePanel";
import { useFocusWhenUnblocked, useNotificationAccess } from "@/hooks/useNotificationAccess";

/**
 * The prayer's alerts, shown only when they can arrive. With notifications not allowed, one panel
 * stands in for them and offers the way to allow them; the stored settings wait unchanged.
 */
export const PrayerAlerts = ({ prayerId }: { prayerId: PrayerId }) => {
  const { t } = useTranslation();
  const { blocked, notAsked, action } = useNotificationAccess();
  const athan = useRef<ViewInstance>(null);
  useFocusWhenUnblocked(blocked, athan);

  return (
    <Section
      kind={SECTION_KIND.LABEL}
      title={t("prayerDetail.sections.alerts")}
      accessory={blocked ? undefined : <CustomAlertsTag prayerId={prayerId} />}>
      {blocked ? (
        <StatePanel
          variant={STATE_PANEL_VARIANT.FLAT}
          kind={STATE_PANEL_KIND.ERROR}
          title={t(
            notAsked ? "alerts.permission.notAsked.title" : "alerts.permission.denied.title"
          )}
          body={t(notAsked ? "alerts.permission.notAsked.body" : "alerts.permission.denied.body")}
          action={action}
        />
      ) : (
        <>
          <AthanGroup prayerId={prayerId} ref={athan} />
          <IqamaGroup prayerId={prayerId} />
          <PreAthanGroup prayerId={prayerId} />
          <AlertActions prayerId={prayerId} />
        </>
      )}
    </Section>
  );
};
