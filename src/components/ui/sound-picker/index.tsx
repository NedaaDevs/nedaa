import { useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react-native";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable, type PressableProps } from "@/components/ui/pressable";
import { SoundPreview } from "@/components/ui/sound-preview";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { CUSTOM_SOUND_MAX_MB } from "@/constants/CustomSound";
import { PlatformType } from "@/enums/app";
import { useCustomSoundActions } from "@/hooks/useCustomSoundActions";
import type { AddCustomSoundResult } from "@/types/customSound";
import type { SoundChoice } from "@/types/sound";
import { CUSTOM_SOUND_REPLACEMENT } from "@/utils/customSoundManager";
import { chosenSoundLabel } from "@/utils/sound";

export type SoundPickerProps<K extends string> = {
  /** Captions the trigger and names it and the list, e.g. "Sound". */
  label: string;
  /** Every sound in the order the list shows them. */
  options: readonly SoundChoice<K>[];
  value: K;
  onChange: (value: K) => void;
  /** The sheet that adds a sound file; the list offers "Add a sound" with it. */
  addSheet?: (sheet: AddSheetProps) => ReactNode;
  /** False where the caller has its own control for the chosen sound. */
  showPreview?: boolean;
  /** Holds the trigger and the preview while the caller is busy. */
  disabled?: boolean;
};

export type AddSheetProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result: AddCustomSoundResult) => void;
};

/** Names the delete action a screen reader offers on the user's own sounds. */
const DELETE_ACTION = "delete";

/** Opens every sound in place, beside a preview of the chosen one. */
export const SoundPicker = <K extends string>({
  label,
  options,
  value,
  onChange,
  addSheet,
  showPreview = true,
  disabled = false,
}: SoundPickerProps<K>) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const { add, remove } = useCustomSoundActions();
  // Only Android plays a sound file the user adds.
  const ownSounds = Platform.OS === PlatformType.ANDROID;
  const bundled = ownSounds ? options.filter((option) => !option.customSoundId) : options;
  const custom = ownSounds ? options.filter((option) => option.customSoundId) : [];

  const chosenLabel = chosenSoundLabel(options, value, t);
  const previewSource = options.find((option) => option.value === value)?.previewSource ?? null;

  const pick = (option: K) => {
    setOpen(false);
    if (option !== value) onChange(option);
  };

  // Deleting the chosen sound hands its owner the replacement for its draft.
  const removeSound = async (option: SoundChoice<K>, id: string) => {
    if (!(await remove(id)) || option.value !== value) return;
    const replacement = options.find((choice) => choice.value === CUSTOM_SOUND_REPLACEMENT);
    if (replacement) onChange(replacement.value);
  };

  const radio = (option: SoundChoice<K>, extra: Partial<PressableProps> = {}) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        onPress={() => pick(option.value)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityLabel={option.label}
        accessibilityState={{ selected }}
        flex={1}
        flexDirection="row"
        alignItems="center"
        gap="$inline"
        paddingHorizontal="$2"
        borderRadius="$chip"
        backgroundColor={selected ? "$accentSoft" : "transparent"}
        {...extra}>
        <Text flex={1} size="sm" color="$fg">
          {option.label}
        </Text>
        {selected ? <Icon as={Check} size="sm" color="$fg" /> : null}
      </Pressable>
    );
  };

  return (
    <VStack gap="$tight">
      {/* The trigger speaks the label, so a screen reader skips the caption. */}
      <Text
        size="helper"
        fontWeight="600"
        typography="helper"
        color="$muted"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {label}
      </Text>
      <HStack alignItems="center" gap="$inline">
        <Pressable
          onPress={() => setOpen(!open)}
          disabled={disabled}
          accessibilityLabel={t("a11y.join", { first: label, second: chosenLabel })}
          accessibilityHint={t("a11y.prayerDetail.soundPicker.triggerHint")}
          accessibilityState={{ expanded: open }}
          flex={1}
          flexDirection="row"
          alignItems="center"
          gap="$inline"
          paddingHorizontal="$2.5"
          borderWidth={1}
          borderColor="$border"
          borderRadius="$control"
          backgroundColor="$surface2Soft">
          <Text flex={1} size="sm" color="$fg" numberOfLines={1}>
            {chosenLabel}
          </Text>
          <Icon as={open ? ChevronUp : ChevronDown} size="sm" color="$muted" />
        </Pressable>
        {showPreview ? (
          <SoundPreview
            source={previewSource}
            playLabel={t("a11y.prayerDetail.soundPicker.preview", { name: chosenLabel })}
            stopLabel={t("a11y.prayerDetail.soundPicker.stop", { name: chosenLabel })}
            disabled={disabled}
          />
        ) : null}
      </HStack>
      {open ? (
        <VStack
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
          marginTop="$0.5"
          gap="$tight"
          padding="$1.5"
          borderWidth={1}
          borderColor="$border"
          borderRadius="$control"
          backgroundColor="$surface2Soft">
          {bundled.map((option) => radio(option))}
          {custom.length > 0 ? (
            <Text
              size="helper"
              typography="helper"
              color="$muted"
              paddingHorizontal="$2"
              paddingTop="$1.5"
              accessibilityRole="header">
              {t("soundPicker.yourSounds")}
            </Text>
          ) : null}
          {custom.map((option) => {
            const id = option.customSoundId;
            if (!id) return null;
            const deleteLabel = t("a11y.customSound.deleteSound", { name: option.label });
            return (
              <HStack key={option.value} alignItems="center" gap="$tight">
                {radio(option, {
                  accessibilityActions: [{ name: DELETE_ACTION, label: deleteLabel }],
                  // A busy owner holds the delete, as it holds the buttons.
                  onAccessibilityAction: ({ nativeEvent }) => {
                    if (disabled || nativeEvent.actionName !== DELETE_ACTION) return;
                    void removeSound(option, id);
                  },
                })}
                <Pressable
                  onPress={() => void removeSound(option, id)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={deleteLabel}
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="$chip">
                  <Icon as={Trash2} size="sm" color="$muted" />
                </Pressable>
              </HStack>
            );
          })}
          {ownSounds && addSheet ? (
            <VStack
              borderTopWidth={custom.length > 0 ? 0 : 1}
              borderColor="$border"
              paddingTop={custom.length > 0 ? 0 : "$tight"}>
              <Pressable
                onPress={() => setAdding(true)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={t("soundPicker.addSound")}
                accessibilityHint={t("soundPicker.addCaption", { maxMb: CUSTOM_SOUND_MAX_MB })}
                flexDirection="row"
                alignItems="center"
                gap="$inline"
                paddingHorizontal="$2"
                borderRadius="$chip">
                <Icon as={Plus} size="sm" color="$fg" />
                <Text flex={1} size="sm" color="$fg">
                  {t("soundPicker.addSound")}
                </Text>
              </Pressable>
              <Text
                size="helper"
                typography="helper"
                color="$muted"
                paddingHorizontal="$2"
                paddingBottom="$1"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants">
                {t("soundPicker.addCaption", { maxMb: CUSTOM_SOUND_MAX_MB })}
              </Text>
            </VStack>
          ) : null}
        </VStack>
      ) : null}
      {ownSounds && addSheet
        ? addSheet({
            isOpen: adding,
            onClose: () => setAdding(false),
            onSuccess: (result) => void add(result),
          })
        : null}
    </VStack>
  );
};
