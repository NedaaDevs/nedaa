import { ActivityIndicator, Pressable } from "react-native";
import { YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { QURAN_SCREEN_ID, QURAN_THEME_COLORS } from "@/constants/Quran";
import { QuranDbReadyState, type QuranThemeType } from "@/enums/quran";
import { touchFloor } from "@/components/ui/pressable/touchPad";

interface QuranDbGateProps {
  state: typeof QuranDbReadyState.LOADING | typeof QuranDbReadyState.ERROR;
  showLoading: boolean;
  quranTheme: QuranThemeType;
  onRetry: () => void;
}

// The paper stays visible while the DB opens.
const QuranDbGate = ({ state, showLoading, quranTheme, onRetry }: QuranDbGateProps) => {
  const { t } = useTranslation();
  const colors = QURAN_THEME_COLORS[quranTheme];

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
            <Text size="md" style={{ color: colors.textTint ?? colors.headerColor }}>
              {t("quran.db.preparing")}
            </Text>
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
