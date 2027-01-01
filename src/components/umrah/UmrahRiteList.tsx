import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { NumberBadge } from "@/components/ui/number-badge";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { SECTION_KIND } from "@/constants/Section";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { ActiveProgress } from "@/types/umrah";

/** Test ids for the rites, by the rite's index. */
export const umrahRiteRowId = (index: number) => `umrah-rite-${index}`;

/** The box of a rite's name and state, by the rite's index. */
export const umrahRiteWordsId = (index: number) => `umrah-rite-words-${index}`;

/** The four rites in order: what each holds, or how far it came. */
const useRites = (progress: ActiveProgress | null) => {
  const { t } = useTranslation();
  return UMRAH_STAGES.map((stage, index) => {
    const title = t(stage.titleKey);
    const done = progress?.completedStages.includes(stage.id) ?? false;
    const current = progress !== null && !done && index === progress.currentStageIndex;
    // The rite under way shows only its highlight; a reader still hears it.
    const status = !progress
      ? t(stage.subtitleKey)
      : done
        ? t("umrah.home.riteDone")
        : current
          ? null
          : t("umrah.home.riteNotStarted");
    const spoken = t("a11y.join", { first: title, second: status ?? t("a11y.umrah.riteNow") });
    return { id: stage.id, index, title, current, status, spoken };
  });
};

type RiteWordsProps = {
  title: string;
  status: string | null;
  current: boolean;
  size: "md" | "lg";
  centred?: boolean;
};

/** A rite's name and its state; the rite under way is in the accent. */
const RiteWords = ({ title, status, current, size, centred = false }: RiteWordsProps) => {
  const textAlign = centred ? "center" : undefined;
  return (
    <>
      <Text
        size={size}
        bold={current}
        color={current ? "$accentText" : "$fg"}
        textAlign={textAlign}>
        {title}
      </Text>
      {status ? (
        <Text size="helper" typography="helper" color="$muted" textAlign={textAlign}>
          {status}
        </Text>
      ) : null}
    </>
  );
};

type Props = {
  progress: ActiveProgress | null;
};

/** The rites as a list, to read; `inline` sets each state at the end of its rite's line. */
export const UmrahRiteList = ({ progress, inline = false }: Props & { inline?: boolean }) => {
  const { t } = useTranslation();
  return (
    <Section title={t("umrah.home.rites")} kind={SECTION_KIND.LABEL}>
      <ListGroup>
        {useRites(progress).map(({ id, index, title, current, status, spoken }) => (
          <HStack
            key={id}
            testID={umrahRiteRowId(index)}
            alignItems="center"
            gap="$3"
            minHeight="$target"
            paddingHorizontal="$4"
            paddingVertical="$3"
            backgroundColor={current ? "$accentSoft" : undefined}
            accessible
            accessibilityLabel={spoken}>
            <NumberBadge n={index + 1} size="md" />
            <Box
              testID={umrahRiteWordsId(index)}
              flex={1}
              minWidth={0}
              flexDirection={inline ? "row" : "column"}
              flexWrap={inline ? "wrap" : "nowrap"}
              alignItems={inline ? "center" : undefined}
              justifyContent={inline ? "space-between" : undefined}
              columnGap="$3">
              <RiteWords title={title} status={status} current={current} size="md" />
            </Box>
          </HStack>
        ))}
      </ListGroup>
    </Section>
  );
};

/** The rites as one row of equal cards, for a wide column. */
export const UmrahRiteCards = ({ progress }: Props) => {
  const { t } = useTranslation();
  return (
    <HStack gap="$2.5" accessibilityRole="list" accessibilityLabel={t("umrah.home.rites")}>
      {useRites(progress).map(({ id, index, title, current, status, spoken }) => (
        <Card
          key={id}
          testID={umrahRiteRowId(index)}
          flex={1}
          minWidth={0}
          alignItems="center"
          justifyContent="center"
          gap="$1.5"
          backgroundColor={current ? "$accentSoft" : "$surfaceGlass"}
          accessible
          accessibilityLabel={spoken}>
          <NumberBadge n={index + 1} size="md" />
          <RiteWords title={title} status={status} current={current} size="lg" centred />
        </Card>
      ))}
    </HStack>
  );
};
