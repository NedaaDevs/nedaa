import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react-native";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

/** Test ids for the menu's rows. */
export const UMRAH_MENU_PART = {
  AUDIENCE: "umrah-menu-audience",
  PREPARE: "umrah-menu-prepare",
  HISTORY: "umrah-menu-history",
  START_OVER: "umrah-menu-start-over",
} as const;

type Props = {
  isOpen: boolean;
  /** Who the guide is for, as the row's value. */
  audience: string;
  onAudience: () => void;
  onPrepare: () => void;
  /** Left out while no past Umrah is saved; the row is not drawn. */
  onHistory?: () => void;
  onStartOver: () => void;
  onClose: () => void;
};

/** The guide's settings and places, with clearing the Umrah set apart. */
export const UmrahGuideMenu = ({
  isOpen,
  audience,
  onAudience,
  onPrepare,
  onHistory,
  onStartOver,
  onClose,
}: Props) => {
  const { t } = useTranslation();
  // Each row closes the menu before it opens what it names.
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  const startOver = t("umrah.menu.startOver");
  const asksFirst = t("umrah.menu.asksFirst");

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("umrah.home.menu")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <ListGroup>
            <ListRow
              variant={LIST_ROW_VARIANT.GROUPED}
              title={t("umrah.menu.audience")}
              value={audience}
              onPress={then(onAudience)}
              testID={UMRAH_MENU_PART.AUDIENCE}
            />
            <ListRow
              variant={LIST_ROW_VARIANT.GROUPED}
              title={t("umrah.prepare.title")}
              onPress={then(onPrepare)}
              testID={UMRAH_MENU_PART.PREPARE}
            />
            {onHistory ? (
              <ListRow
                variant={LIST_ROW_VARIANT.GROUPED}
                title={t("umrah.history.title")}
                onPress={then(onHistory)}
                testID={UMRAH_MENU_PART.HISTORY}
              />
            ) : null}
          </ListGroup>
          <ListGroup>
            <Pressable
              testID={UMRAH_MENU_PART.START_OVER}
              onPress={then(onStartOver)}
              minHeight="$target"
              paddingHorizontal="$4"
              paddingVertical="$3"
              justifyContent="center"
              pressStyle={{ backgroundColor: "$pressed" }}
              accessibilityRole="button"
              accessibilityLabel={t("a11y.join", { first: startOver, second: asksFirst })}>
              <HStack alignItems="center" gap="$3">
                <Icon as={RotateCcw} size="md" color="$danger" />
                <VStack flex={1} minWidth={0}>
                  <Text size="md" color="$danger">
                    {startOver}
                  </Text>
                  <Text size="helper" typography="helper" color="$muted">
                    {asksFirst}
                  </Text>
                </VStack>
              </HStack>
            </Pressable>
          </ListGroup>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
