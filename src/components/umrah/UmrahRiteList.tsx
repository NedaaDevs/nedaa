import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { NumberBadge } from "@/components/ui/number-badge";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { SECTION_KIND } from "@/constants/Section";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { ActiveProgress } from "@/types/umrah";

/** Test ids for the rows, by the rite's index. */
export const umrahRiteRowId = (index: number) => `umrah-rite-${index}`;

type Props = { progress: ActiveProgress | null };

/** The four rites in order, to read: what each holds, or how far it came. */
export const UmrahRiteList = ({ progress }: Props) => {
  const { t } = useTranslation();
  return (
    <Section title={t("umrah.home.rites")} kind={SECTION_KIND.LABEL}>
      <ListGroup>
        {UMRAH_STAGES.map((stage, index) => {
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
          const spoken = status ?? t("a11y.umrah.riteNow");
          return (
            <HStack
              key={stage.id}
              testID={umrahRiteRowId(index)}
              alignItems="center"
              gap="$3"
              minHeight="$target"
              paddingHorizontal="$4"
              paddingVertical="$3"
              backgroundColor={current ? "$accentSoft" : undefined}
              accessible
              accessibilityLabel={t("a11y.join", { first: title, second: spoken })}>
              <NumberBadge n={index + 1} size="md" />
              <VStack flex={1} minWidth={0}>
                <Text size="md" bold={current} color={current ? "$accentText" : "$fg"}>
                  {title}
                </Text>
                {status ? (
                  <Text size="helper" typography="helper" color="$muted">
                    {status}
                  </Text>
                ) : null}
              </VStack>
            </HStack>
          );
        })}
      </ListGroup>
    </Section>
  );
};
