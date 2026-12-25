import { useTranslation } from "react-i18next";

import DhikrWord from "@/components/alarm/challenges/DhikrWord";
import { Text, type TextProps } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import type { AlarmSaying } from "@/constants/AlarmRinging";
import { AppLocale } from "@/enums/app";

type Props = AlarmSaying & {
  /** The Arabic's type size; its line box must clear the tashkeel. */
  type: { fontSize: number; lineHeight: number };
  meaningSize: TextProps["size"];
} & Pick<TextProps, "color" | "fontWeight">;

/** Words said in Arabic in every locale, over their meaning. */
const ArabicSaying = ({ words, meaning, type, meaningSize, color, fontWeight }: Props) => {
  const { t } = useTranslation();
  const said = t(meaning);
  return (
    <VStack gap="$tight">
      <DhikrWord
        type={type}
        accessibilityLanguage={AppLocale.AR}
        fontWeight={fontWeight}
        color={color}
        textAlign="center">
        {words}
      </DhikrWord>
      {/* A meaning that is the words themselves, as in Arabic, is not said twice. */}
      {said === words ? null : (
        <Text size={meaningSize} color="$muted" textAlign="center">
          {said}
        </Text>
      )}
    </VStack>
  );
};

export default ArabicSaying;
