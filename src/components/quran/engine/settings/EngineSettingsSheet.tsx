import type { ParseKeys } from "i18next";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useRef, useState, type ComponentType, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";

import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import ClassicReaderRow from "@/components/quran/engine/settings/ClassicReaderRow";
import EngineDevSection from "@/components/quran/engine/settings/EngineDevSection";
import EngineLibraryRow from "@/components/quran/engine/settings/EngineLibraryRow";
import MushafRow from "@/components/quran/engine/settings/MushafRow";
import MutashabihatRow from "@/components/quran/engine/settings/MutashabihatRow";
import PageColourRow from "@/components/quran/engine/settings/PageColourRow";
import ReaderViewRow from "@/components/quran/engine/settings/ReaderViewRow";
import ReadingRow from "@/components/quran/engine/settings/ReadingRow";
import StatusBarRow from "@/components/quran/engine/settings/StatusBarRow";
import TajweedRow from "@/components/quran/engine/settings/TajweedRow";
import TwoPagesRow from "@/components/quran/engine/settings/TwoPagesRow";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Section } from "@/components/ui/section";
import { SwitchGroup } from "@/components/ui/switch-group";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";
import { ReaderSettingsRow, ReaderSheetSize, ReaderView } from "@/enums/quranReader";
import { useEngineMushafs } from "@/hooks/useEngineMushafs";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useReaderView } from "@/hooks/useReaderView";
import { usePreferencesStore } from "@/stores/preferences";
import { layoutFocus } from "@/utils/layoutFocus";

type EngineSettingsSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Gets the screen reader back once the sheet closes: its opener. */
  finalFocus?: RefObject<HostInstance | null>;
};

const SHARED_ROWS = [
  ReaderSettingsRow.MUSHAF,
  ReaderSettingsRow.VIEW,
  ReaderSettingsRow.PAGE,
  ReaderSettingsRow.READING,
  ReaderSettingsRow.TWO_PAGES,
  ReaderSettingsRow.TAJWEED,
  ReaderSettingsRow.STATUS_BAR,
] as const;

const EXTRA_ROWS = [
  ReaderSettingsRow.SIMILAR_VERSES,
  ReaderSettingsRow.LARGE_CONTROLS,
  ReaderSettingsRow.CLASSIC_READER,
  ReaderSettingsRow.LIBRARY,
  ReaderSettingsRow.DEVELOPER,
] as const;

const ROWS_BY_VIEW = {
  [ReaderView.SIMPLE]: [...SHARED_ROWS, ReaderSettingsRow.ALL_SETTINGS],
  [ReaderView.FULL]: [...SHARED_ROWS, ...EXTRA_ROWS],
} as const satisfies Record<ReaderView, readonly ReaderSettingsRow[]>;

type RowProps = {
  onClose: () => void;
  expanded: boolean;
  onToggle: () => void;
  /** Moves reader focus to the row's section title. */
  focusHead?: () => void;
};

const AllSettingsRow = ({ expanded, onToggle }: Pick<RowProps, "expanded" | "onToggle">) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const title = t(expanded ? "common.back" : "quran.settings.allSettings");
  const chevron = (
    <Icon as={expanded === isRTL ? ChevronRight : ChevronLeft} size="lg" color="$muted" />
  );

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={expanded ? t("a11y.back") : title}
      accessibilityHint={expanded ? undefined : t("a11y.quran.allSettingsHint")}
      accessibilityState={{ expanded }}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      minHeight="$14"
      paddingHorizontal="$1">
      {expanded ? chevron : null}
      <Text size="md" fontWeight="600" color="$fg" flex={1}>
        {title}
      </Text>
      {expanded ? null : chevron}
    </Pressable>
  );
};

const LargeControlsRow = () => {
  const { t } = useTranslation();
  const on = usePreferencesStore((state) => state.largeControls);
  const setOn = usePreferencesStore((state) => state.setLargeControls);

  return <SwitchGroup label={t("quran.settings.largeControls")} value={on} onValueChange={setOn} />;
};

const SheetDevSection = () => {
  const chrome = useQuranChromeColors();
  return __DEV__ ? (
    <VStack marginTop="$3">
      <EngineDevSection chrome={chrome} />
    </VStack>
  ) : null;
};

const ROWS: Record<ReaderSettingsRow, { Component: ComponentType<RowProps>; title?: ParseKeys }> = {
  [ReaderSettingsRow.MUSHAF]: { Component: MushafRow, title: "quran.mushaf.title" },
  [ReaderSettingsRow.VIEW]: { Component: ReaderViewRow, title: "quran.reader.view.title" },
  [ReaderSettingsRow.PAGE]: { Component: PageColourRow, title: "quran.display.page" },
  [ReaderSettingsRow.READING]: { Component: ReadingRow, title: "quran.display.reading" },
  [ReaderSettingsRow.TWO_PAGES]: { Component: TwoPagesRow },
  [ReaderSettingsRow.TAJWEED]: { Component: TajweedRow },
  [ReaderSettingsRow.STATUS_BAR]: { Component: StatusBarRow },
  [ReaderSettingsRow.ALL_SETTINGS]: { Component: AllSettingsRow },
  [ReaderSettingsRow.SIMILAR_VERSES]: { Component: MutashabihatRow },
  [ReaderSettingsRow.LARGE_CONTROLS]: { Component: LargeControlsRow },
  [ReaderSettingsRow.CLASSIC_READER]: { Component: ClassicReaderRow },
  [ReaderSettingsRow.LIBRARY]: { Component: EngineLibraryRow, title: "quran.settings.library" },
  [ReaderSettingsRow.DEVELOPER]: { Component: SheetDevSection },
};

/** The new reader's settings: view, page, reading, and what is saved. */
const EngineSettingsSheet = ({ open, onClose, finalFocus }: EngineSettingsSheetProps) => {
  const { t } = useTranslation();
  const title = useRef<HostInstance>(null);
  const { view } = useReaderView();
  const quranTheme = useReaderPage().theme;
  const [expanded, setExpanded] = useState(false);
  // The Library's title: where focus goes once a deleted edition's row leaves.
  const [libraryHead] = useState(layoutFocus);
  const showExtras = expanded && open && view === ReaderView.SIMPLE;
  if (expanded && !showExtras) setExpanded(false);

  const choosesMushaf = useEngineMushafs().mushafs.length > 1;
  const rows = [...ROWS_BY_VIEW[view], ...(showExtras ? EXTRA_ROWS : [])].filter(
    (id) => choosesMushaf || id !== ReaderSettingsRow.MUSHAF
  );
  const onToggle = () => setExpanded((value) => !value);

  return (
    <ReaderBottomSheet
      open={open}
      onClose={onClose}
      quranTheme={quranTheme}
      name="settings"
      modal
      initialFocus={title}
      finalFocus={finalFocus}
      size={ReaderSheetSize.FIT_THEN_SCROLL}>
      <PaperTheme quranTheme={quranTheme}>
        <VStack gap="$5" paddingTop="$2">
          <Text ref={title} size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
            {t("quran.settings.title")}
          </Text>
          <VStack gap="$2">
            {rows.map((id, index) => {
              const { Component, title } = ROWS[id];
              const head = id === ReaderSettingsRow.LIBRARY ? libraryHead : undefined;
              const row = (
                <Component
                  key={id}
                  onClose={onClose}
                  expanded={showExtras}
                  onToggle={onToggle}
                  focusHead={head?.focus}
                />
              );
              return title ? (
                <VStack key={id} marginTop={index === 0 ? undefined : "$3"}>
                  <Section title={t(title)} titleFocus={head}>
                    {row}
                  </Section>
                </VStack>
              ) : (
                row
              );
            })}
          </VStack>
        </VStack>
      </PaperTheme>
    </ReaderBottomSheet>
  );
};

export default EngineSettingsSheet;
