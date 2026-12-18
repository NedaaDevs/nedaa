import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlarmClock, FileText, Headphones, PenLine, Smartphone } from "lucide-react-native";

import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SwitchGroup } from "@/components/ui/switch-group";
import { Section } from "@/components/ui/section";
import { SECTION_KIND } from "@/constants/Section";
import type { LayoutFocus } from "@/utils/layoutFocus";

type Props = {
  /** The technical log goes with the report. */
  log: boolean;
  compact?: boolean;
  logControl?: { disabled: boolean; onChange: (value: boolean) => void };
  onSeeContents?: () => void;
  previewOpen?: boolean;
  /** A row for the person's own note. */
  note?: boolean;
  /** The alarm details go with the report. */
  alarm?: boolean;
  /** The Athkar reciter and playback mode go with the report. */
  athkar?: boolean;
  /** Reader focus for the list's title, sent once it is laid out. */
  titleFocus?: LayoutFocus;
  /** Shown under the list, such as a preview of the log. */
  footer?: ReactNode;
};

/** What a report carries, row by row; the app and phone details always go. */
export const ReportContents = ({
  log,
  compact = false,
  logControl,
  onSeeContents,
  previewOpen,
  note = false,
  alarm = false,
  athkar = false,
  titleFocus,
  footer,
}: Props) => {
  const { t } = useTranslation();
  return (
    <Section title={t("report.contents.title")} kind={SECTION_KIND.LABEL} titleFocus={titleFocus}>
      <ListGroup>
        {logControl ? (
          <SwitchGroup
            key="log"
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={FileText}
            label={t("report.contents.log")}
            spokenLabel={t("a11y.feedback.sendLog")}
            summary={t("feedback.logs.subtitle")}
            value={log}
            busy={logControl.disabled}
            onValueChange={logControl.onChange}
          />
        ) : log ? (
          <ListRow
            key="log"
            item
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={FileText}
            title={t("report.contents.log")}
            status={t("feedback.logs.subtitle")}
          />
        ) : null}
        <ListRow
          key="device"
          item
          variant={LIST_ROW_VARIANT.GROUPED}
          icon={Smartphone}
          title={t("report.contents.device")}
          status={compact ? undefined : t("report.contents.deviceBody")}
        />
        {alarm ? (
          <ListRow
            key="alarm"
            item
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={AlarmClock}
            title={t("report.contents.alarm")}
            status={compact ? undefined : t("report.contents.alarmBody")}
          />
        ) : null}
        {athkar ? (
          <ListRow
            key="athkar"
            item
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={Headphones}
            title={t("report.contents.athkar")}
            status={compact ? undefined : t("report.contents.athkarBody")}
          />
        ) : null}
        {note ? (
          <ListRow
            key="note"
            item
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={PenLine}
            title={t("report.contents.note")}
          />
        ) : null}
        {onSeeContents ? (
          <ListRow
            key="preview"
            variant={LIST_ROW_VARIANT.GROUPED}
            title={t("report.seeContents")}
            expanded={previewOpen}
            onPress={onSeeContents}
          />
        ) : null}
      </ListGroup>
      {footer}
    </Section>
  );
};
