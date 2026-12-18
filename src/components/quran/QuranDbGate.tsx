import { ActivityIndicator, Pressable } from "react-native";
import { YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { QURAN_SCREEN_ID, QURAN_THEME_COLORS } from "@/constants/Quran";
import { QuranDbReadyState, type QuranThemeType } from "@/enums/quran";
import { touchFloor } from "@/components/ui/pressable/touchPad";

interface QuranDbGateProps {
  state: typeof QuranDbReadyState.LOADING | typeof QuranDbReadyState.ERROR;
  showLoading: boolean;
  requiresDownload: boolean;
  quranTheme: QuranThemeType;
  onRetry: () => void;
}

/** Keeps the two lines wrapping alike on a phone and a tablet. */
const DOWNLOAD_NOTE_MAX_WIDTH = 320;
/** Quiets the detail in the title's own ink, so contrast holds on every theme. */
const DOWNLOAD_DETAIL_OPACITY = 0.72;

// The paper stays visible while the DB opens.
const QuranDbGate = ({
  state,
  showLoading,
  requiresDownload,
  quranTheme,
  onRetry,
}: QuranDbGateProps) => {
  const { t } = useTranslation();
  const colors = QURAN_THEME_COLORS[quranTheme];
  const downloadTitle = t("quran.db.downloadingTitle");
  const downloadDetail = t("quran.db.downloadingDetail");

  return (
    <YStack
      flex={1}
      testID={QURAN_SCREEN_ID}
      alignItems="center"
      justifyContent="center"
      gap="$4"
      paddingHorizontal="$6"
      style={{ backgroundColor: colors.background }}>
      {state === QuranDbReadyState.LOADING ? (
        showLoading && (
          <>
            <ActivityIndicator color={colors.headerColor} />
            {requiresDownload ? (
              <YStack
                accessible
                accessibilityLabel={`${downloadTitle}. ${downloadDetail}`}
                alignItems="center"
                gap="$2"
                width="100%"
                maxWidth={DOWNLOAD_NOTE_MAX_WIDTH}>
                <Text
                  size="md"
                  fontWeight="600"
                  style={{ color: colors.textTint ?? colors.headerColor, textAlign: "center" }}>
                  {downloadTitle}
                </Text>
                <Text
                  size="sm"
                  style={{
                    color: colors.textTint ?? colors.headerColor,
                    opacity: DOWNLOAD_DETAIL_OPACITY,
                    textAlign: "center",
                  }}>
                  {downloadDetail}
                </Text>
                <SpokenStatus message={`${downloadTitle}. ${downloadDetail}`} />
              </YStack>
            ) : (
              <Text size="md" style={{ color: colors.textTint ?? colors.headerColor }}>
                {t("quran.db.preparing")}
              </Text>
            )}
          </>
        )
      ) : (
        <>
          <Text size="md" style={{ color: colors.headerColor, textAlign: "center" }}>
            {t("quran.db.error")}
          </Text>
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel={t("quran.db.retry")}
            style={{
              paddingHorizontal: 24,
              paddingVertical: 12,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: colors.headerColor,
              ...touchFloor(),
            }}>
            <Text size="md" bold style={{ color: colors.headerColor }}>
              {t("quran.db.retry")}
            </Text>
          </Pressable>
        </>
      )}
    </YStack>
  );
};

export default QuranDbGate;
