import { useRef } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";

import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useHaptic } from "@/hooks/useHaptic";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useNotificationStore } from "@/stores/notification";
import type { AddCustomSoundResult, CustomSound } from "@/types/customSound";
import {
  CUSTOM_SOUND_REPLACEMENT,
  deleteCustomSoundFromMediaStore,
  describeCustomSoundUsages,
  getAlarmUsagesForUri,
  getCustomSoundUsages,
  releaseCustomSoundFromAlarms,
  replaceCustomSoundInSettings,
} from "@/utils/customSoundManager";

/** Adds an accepted sound; deletes one behind the confirms. */
export const useCustomSoundActions = () => {
  const { t } = useTranslation();
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);
  const hapticSuccess = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const addCustomSound = useCustomSoundsStore((state) => state.addCustomSound);
  const deleteCustomSound = useCustomSoundsStore((state) => state.deleteCustomSound);
  const deleting = useRef(new Set<string>());

  const add = async (result: AddCustomSoundResult) => {
    if (!result.success) return;
    await addCustomSound(result.sound);
    hapticSuccess();
  };

  const failed = (message: string) =>
    Alert.alert(t("notification.customSound.deleteFailedTitle"), t(message));

  // Alarms go first: nothing changes until they take the new sound.
  const removeSound = async (
    sound: CustomSound,
    replaceNotifications: boolean
  ): Promise<boolean> => {
    if (!(await releaseCustomSoundFromAlarms(sound.contentUri))) {
      failed("notification.customSound.deleteFailedMessage");
      return false;
    }
    if (replaceNotifications) {
      const { settings, updateSettings } = useNotificationStore.getState();
      await updateSettings(
        replaceCustomSoundInSettings(sound.id, CUSTOM_SOUND_REPLACEMENT, settings)
      );
    }
    // A file that survives keeps its entry, so the list matches the disk.
    if (!(await deleteCustomSoundFromMediaStore(sound.contentUri))) {
      failed("notification.customSound.deleteFileFailedMessage");
      return false;
    }
    await deleteCustomSound(sound.id);
    return true;
  };

  // Resolves once the dialog is answered and the confirmed work is done;
  // true only when that work went through.
  const confirmThen = (
    title: string,
    message: string,
    confirmLabel: string,
    onConfirm: () => Promise<boolean>
  ): Promise<boolean> =>
    new Promise((resolve) => {
      Alert.alert(
        title,
        message,
        [
          { text: t("common.cancel"), style: "cancel", onPress: () => resolve(false) },
          {
            text: confirmLabel,
            style: "destructive",
            onPress: async () => {
              hapticMedium();
              resolve(await onConfirm());
            },
          },
        ],
        { onDismiss: () => resolve(false) }
      );
    });

  const confirmDelete = async (sound: CustomSound): Promise<boolean> => {
    const alarmUsages = await getAlarmUsagesForUri(sound.contentUri);
    // An unread alarm database could still point an alarm at the file.
    if (alarmUsages === null) {
      failed("notification.customSound.deleteUnknownMessage");
      return false;
    }
    // Read after the lookup, so a pick made while it ran counts.
    const { settings, getUsedCustomSounds } = useNotificationStore.getState();
    const usages = getCustomSoundUsages(sound.id, settings);
    const inUse = getUsedCustomSounds().has(sound.id) || alarmUsages.length > 0;

    if (inUse && usages.length + alarmUsages.length > 0) {
      return confirmThen(
        t("notification.customSound.deleteInUseTitle"),
        t("notification.customSound.deleteInUseMessage", {
          name: sound.name,
          usages: describeCustomSoundUsages(usages, alarmUsages, t),
          replacement: t("notification.sound.beep"),
        }),
        t("notification.customSound.replaceAndDelete"),
        () => removeSound(sound, true)
      );
    }
    return confirmThen(
      t("notification.customSound.deleteTitle"),
      t("notification.customSound.deleteMessage", { name: sound.name }),
      t("common.delete"),
      () => removeSound(sound, false)
    );
  };

  // Reading alarm usage is async, so a second tap would open a second dialog.
  // True once the sound is gone.
  const remove = async (id: string): Promise<boolean> => {
    const sound = useCustomSoundsStore.getState().customSounds.find((s) => s.id === id);
    if (!sound || deleting.current.has(id)) return false;
    deleting.current.add(id);
    try {
      return await confirmDelete(sound);
    } finally {
      deleting.current.delete(id);
    }
  };

  return { add, remove };
};
