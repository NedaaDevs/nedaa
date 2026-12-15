import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  ayahActionTestId,
  useAyahActions,
  type AyahActionHandlers,
} from "@/components/quran/engine/sheet/ayahActions";
import { ButtonPair } from "@/components/ui/button-pair";
import { SpokenStatus } from "@/components/ui/live-region";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";
import { ReaderView } from "@/enums/quranReader";

type Props = AyahActionHandlers & {
  // Shows the full list of the ayah's actions in the same sheet.
  onMore: () => void;
};

// The Simple view's ayah actions: four full-width rows and a way to the rest.
const SimpleActions = ({ onMore, ...handlers }: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const { items, status, chooser } = useAyahActions(ReaderView.SIMPLE, handlers);

  return (
    <VStack gap="$3">
      <ListGroup>
        {items.map((item) => (
          <ListRow
            key={item.id}
            testID={ayahActionTestId(item.id)}
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={item.icon}
            title={item.label}
            spokenTitle={item.spoken}
            disabled={item.disabled}
            expanded={item.expanded}
            onPress={item.onPress}
          />
        ))}
      </ListGroup>
      {/* Share is the last row, so its choice opens below every action. */}
      {chooser ? (
        // A new choice is a new pair, so the reader's focus moves to it.
        <ButtonPair
          key={chooser.action}
          focusFirst
          primary={chooser.primary}
          secondary={chooser.secondary}
        />
      ) : null}
      <TextAction
        label={t("quran.ayahSheet.more")}
        icon={isRTL ? ChevronLeft : ChevronRight}
        onPress={onMore}
      />
      <SpokenStatus message={status} />
    </VStack>
  );
};

export default SimpleActions;
