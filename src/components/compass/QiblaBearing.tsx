import { useTranslation } from "react-i18next";

import { ListGroup } from "@/components/ui/list-group";
import { ListRow } from "@/components/ui/list-row";

type QiblaBearingProps = {
  /** The bearing as read: degrees and the compass point. */
  bearingText: string;
  /** The bearing in whole degrees, spoken as a count. */
  bearingDegrees: number;
  distanceText: string | null;
};

/** The Qibla bearing and the distance to the Kaaba, in one card. */
export const QiblaBearing = ({ bearingText, bearingDegrees, distanceText }: QiblaBearingProps) => {
  const { t } = useTranslation();

  return (
    <ListGroup>
      <ListRow
        title={t("compass.details.qibla")}
        status={bearingText}
        spokenStatus={t("a11y.compass.degrees", { count: bearingDegrees })}
        item
      />
      {distanceText !== null && (
        <ListRow title={t("compass.details.distance")} status={distanceText} item />
      )}
    </ListGroup>
  );
};
