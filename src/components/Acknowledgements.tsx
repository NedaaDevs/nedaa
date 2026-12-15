import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { MessageSquareText } from "lucide-react-native";

import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Section } from "@/components/ui/section";
import { VStack } from "@/components/ui/vstack";
import { CONTRIBUTORS, CREDIT_SECTIONS, type Credit } from "@/constants/Acknowledgements";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { useHaptic } from "@/hooks/useHaptic";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("app");

/** The credits, the people who helped, and a way to join them. */
const Acknowledgements = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);

  const openSite = async (href: string) => {
    await selectionHaptic();
    await WebBrowser.openBrowserAsync(href).catch((error) =>
      log.e("Acknowledgements", "Source site failed to open", error)
    );
  };

  /** A source: what it gave, in full, then a row for each of its sites. */
  const creditGroup = ({ icon, titleKey, bodyKey, links }: Credit) => (
    <ListGroup key={titleKey}>
      <ListRow
        variant={LIST_ROW_VARIANT.GROUPED}
        icon={icon}
        tile
        title={t(titleKey)}
        status={t(bodyKey)}
      />
      {links.map(({ label, href }) => (
        <ListRow
          key={href}
          variant={LIST_ROW_VARIANT.GROUPED}
          title={label}
          linkLabel={label}
          hint={t("a11y.acknowledgements.openLink", { name: label })}
          onPress={() => openSite(href)}
        />
      ))}
    </ListGroup>
  );

  return (
    <>
      {CREDIT_SECTIONS.map(({ titleKey, credits }) => (
        <Section key={titleKey} title={t(titleKey)} kind={SECTION_KIND.LABEL}>
          <VStack gap="$3">{credits.map(creditGroup)}</VStack>
        </Section>
      ))}

      <Section title={t("settings.acknowledgements.contributors.title")} kind={SECTION_KIND.LABEL}>
        <VStack gap="$3">
          <ListGroup>
            {CONTRIBUTORS.flatMap(({ titleKey, entries }) =>
              entries.map(({ name, detail, detailKey }) => {
                const contribution = t(titleKey);
                const qualifier = detailKey ? t(detailKey) : detail;
                return (
                  <ListRow
                    key={`${titleKey}:${name}`}
                    variant={LIST_ROW_VARIANT.GROUPED}
                    item
                    title={name}
                    status={qualifier ? `${contribution} · ${qualifier}` : contribution}
                    spokenStatus={
                      qualifier
                        ? t("a11y.join", { first: contribution, second: qualifier })
                        : contribution
                    }
                  />
                );
              })
            )}
          </ListGroup>
          <ListGroup>
            <ListRow
              variant={LIST_ROW_VARIANT.GROUPED}
              icon={MessageSquareText}
              tile
              title={t("settings.acknowledgements.contribute.cta")}
              status={t("settings.acknowledgements.contribute.body")}
              hint={t("a11y.acknowledgements.contribute")}
              wrapStatus
              onPress={async () => {
                await selectionHaptic();
                router.push(BACK_DESTINATION.SETTINGS_FEEDBACK.href);
              }}
            />
          </ListGroup>
        </VStack>
      </Section>
    </>
  );
};

export default Acknowledgements;
