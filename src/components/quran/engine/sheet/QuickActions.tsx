import { Bookmark, Check, Copy, Play, Share2, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

// How long Copy shows that it copied.
export const COPIED_MS = 1600;

type Props = {
  // False until quran.db gives the text and page these actions need.
  ready: boolean;
  onPlay: () => void;
  onBookmark: () => void;
  // Each resolves true once the clipboard holds the text.
  onCopyAyah: () => Promise<boolean>;
  // Set only after a press on a word: Copy then asks which to copy.
  onCopyWord: (() => Promise<boolean>) | null;
  onShare: () => void;
};

// One quick action: its icon over its name, on the accent's tint.
const QuickButton = ({
  icon,
  label,
  spoken = label,
  selected,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  spoken?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={spoken}
    accessibilityState={selected === undefined ? { disabled } : { disabled, expanded: selected }}
    opacity={disabled ? 0.4 : 1}
    flex={1}
    minHeight="$14"
    paddingVertical="$2"
    borderRadius="$control"
    backgroundColor="$accentTint"
    alignItems="center"
    justifyContent="center"
    gap="$1">
    <Icon as={icon} size="md" color="$accent" />
    <Text size="2xs" fontWeight="600" color="$accent" numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

// A choice under the quick actions, as wide as its half of the row.
const ChoiceButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    flex={1}
    borderRadius="$control"
    borderWidth={1}
    borderColor="$accentEdge"
    alignItems="center"
    justifyContent="center"
    paddingHorizontal="$3">
    <Text size="sm" fontWeight="600" color="$accent">
      {label}
    </Text>
  </Pressable>
);

// Play, Bookmark, Copy and Share: the four actions an ayah sheet leads with.
const QuickActions = ({ ready, onPlay, onBookmark, onCopyAyah, onCopyWord, onShare }: Props) => {
  const { t } = useTranslation();
  // Counts copies, so a second Copy restarts the moment; 0 shows Copy.
  const [copies, setCopies] = useState(0);
  const copied = copies > 0;
  const [choosing, setChoosing] = useState(false);

  // The timer goes with the sheet, so a closed sheet sets no state.
  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  // A refused or failed write shows and says nothing.
  const copyWith = async (copy: () => Promise<boolean>) => {
    setChoosing(false);
    const copiedIt = await copy().catch(() => false);
    if (copiedIt) setCopies((n) => n + 1);
  };
  const copy = () => (onCopyWord ? setChoosing((open) => !open) : copyWith(onCopyAyah));

  return (
    <VStack gap="$2">
      <HStack gap="$2">
        <QuickButton
          icon={Play}
          label={t("common.play")}
          spoken={t("quran.listen.playAyah")}
          onPress={onPlay}
        />
        <QuickButton
          icon={Bookmark}
          label={t("quran.ayahSheet.bookmark")}
          disabled={!ready}
          onPress={onBookmark}
        />
        <QuickButton
          icon={copied ? Check : Copy}
          label={copied ? t("quran.action.copied") : t("quran.action.copy")}
          selected={onCopyWord ? choosing : undefined}
          disabled={!ready}
          onPress={copy}
        />
        <QuickButton
          icon={Share2}
          label={t("quran.action.share")}
          disabled={!ready}
          onPress={onShare}
        />
      </HStack>
      {choosing && onCopyWord ? (
        <HStack gap="$2">
          <ChoiceButton
            label={t("quran.ayahSheet.copyAyah")}
            onPress={() => copyWith(onCopyAyah)}
          />
          <ChoiceButton
            label={t("quran.ayahSheet.copyWord")}
            onPress={() => copyWith(onCopyWord)}
          />
        </HStack>
      ) : null}
      <SpokenStatus message={copied ? t("quran.action.copied") : null} />
    </VStack>
  );
};

export default QuickActions;
