import { type ReactNode, useRef } from "react";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SIMPLE_TRAY_ORDER } from "@/components/quran/engine/chrome/Tray";
import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ReaderSheetSize, ReaderView } from "@/enums/quranReader";
import type { ReaderViewChoice } from "@/hooks/useReaderView";
import { useReaderPage } from "@/hooks/useReaderPage";

export const VIEW_TILE = { SIMPLE: "view-chooser-simple-tile" } as const;

export const VIEW_ORDER = [ReaderView.SIMPLE, ReaderView.FULL] as const;

export const VIEW_KEYS = {
  [ReaderView.SIMPLE]: { name: "quran.reader.view.simple", line: "quran.reader.view.simpleCard" },
  [ReaderView.FULL]: { name: "quran.reader.view.full", line: "quran.reader.view.fullCard" },
} as const satisfies Record<ReaderView, { name: string; line: string }>;

// A phone's outline, a page's lines and the bars. The edge and the
// tile height have no token.
const PHONE = { width: "$9", height: "$14", edge: 1.5 } as const;
const PAGE_LINES = 5;
const LINE_HEIGHT = "$0.5";
const BAR_HEIGHT = "$1.5";
const TILE_HEIGHT = 7;

const PageLines = () => (
  <VStack flex={1} justifyContent="center" gap="$0.5" paddingHorizontal="$0.5">
    {Array.from({ length: PAGE_LINES }, (_, line) => (
      <Box key={line} height={LINE_HEIGHT} borderRadius="$pill" backgroundColor="$muted" />
    ))}
  </VStack>
);

/** A small picture of each view: fixed bars and buttons, or floating bars. */
const ViewDrawing = ({ view }: { view: ReaderView }) => (
  <VStack
    width={PHONE.width}
    height={PHONE.height}
    borderWidth={PHONE.edge}
    borderColor="$border"
    borderRadius="$chip"
    overflow="hidden"
    padding="$0.5"
    gap="$0.5"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    {view === ReaderView.SIMPLE ? (
      <>
        <Box height={BAR_HEIGHT} backgroundColor="$track" />
        <PageLines />
        <HStack gap="$0.5">
          {SIMPLE_TRAY_ORDER.map((tile) => (
            <Box
              key={tile}
              testID={VIEW_TILE.SIMPLE}
              flex={1}
              height={TILE_HEIGHT}
              borderRadius="$chip"
              backgroundColor="$accentSoft"
            />
          ))}
        </HStack>
      </>
    ) : (
      <>
        <Box height={BAR_HEIGHT} borderRadius="$pill" backgroundColor="$track" />
        <PageLines />
        <Box height={BAR_HEIGHT} borderRadius="$pill" backgroundColor="$track" />
      </>
    )}
  </VStack>
);

type ViewChooserProps = {
  choice: ReaderViewChoice;
  /** Waits while another first-open question is on screen. */
  held?: boolean;
};

/** The first open's choice of view, tried on the reader behind it. */
const ViewChooser = ({ choice, held = false }: ViewChooserProps) => {
  const { t } = useTranslation();
  const title = useRef<HostInstance>(null);
  const insets = useSafeAreaInsets();
  // The sheet wears the page it opens over.
  const quranTheme = useReaderPage().theme;
  // Large text can outgrow the screen, so the sheet then scrolls.
  const scrolls = choice.largeText;
  const body = (content: ReactNode) =>
    scrolls ? (
      <BottomSheetScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        showsVerticalScrollIndicator={false}>
        {content}
      </BottomSheetScrollView>
    ) : (
      content
    );
  return (
    <ReaderBottomSheet
      open={choice.choosing && !held}
      // A sheet put away while held is not a choice.
      onClose={() => {
        if (!held) choice.keep();
      }}
      quranTheme={quranTheme}
      size={scrolls ? ReaderSheetSize.TALL : ReaderSheetSize.FIT}
      name="view-chooser"
      modal
      initialFocus={title}>
      {body(
        <PaperTheme quranTheme={quranTheme}>
          <VStack gap="$4" paddingTop="$2">
            <VStack gap="$tight">
              <Text ref={title} size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
                {t("quran.reader.view.title")}
              </Text>
              <Text size="md" color="$muted">
                {t("quran.reader.view.line")}
              </Text>
            </VStack>
            <ChoiceGroup label={t("quran.reader.view.title")}>
              {VIEW_ORDER.map((view) => (
                <ChoiceRow
                  key={view}
                  title={t(VIEW_KEYS[view].name)}
                  subtitle={t(VIEW_KEYS[view].line)}
                  selected={choice.selected === view}
                  onPress={() => choice.pick(view)}
                  pill={
                    view === choice.suggested ? t("quran.reader.view.suggestedView") : undefined
                  }
                  leading={<ViewDrawing view={view} />}
                />
              ))}
            </ChoiceGroup>
            <VStack gap="$inline">
              <Button onPress={choice.keep}>
                <Button.Text>{t("quran.reader.view.start")}</Button.Text>
              </Button>
              <Text size="helper" color="$muted" textAlign="center">
                {t("quran.reader.view.foot")}
              </Text>
            </VStack>
          </VStack>
        </PaperTheme>
      )}
    </ReaderBottomSheet>
  );
};

export default ViewChooser;
