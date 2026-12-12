import { useState, useSyncExternalStore } from "react";
import { Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  LOCK_HOLD_ACTION,
  LOCK_HOLD_DEFAULT_SECONDS,
  LOCK_HOLD_MAX_SECONDS,
  LOCK_HOLD_STATUS,
  type LockHoldAction,
} from "@/constants/DevLockHold";
import { PlatformType } from "@/enums/app";
import { lockHolder } from "@/services/dev-lock-hold";
import { describeLockHoldState, parseHoldSeconds } from "@/utils/lockHolder";

const ACTION_COPY: Record<LockHoldAction, { label: string; hint: string; effect: string }> = {
  [LOCK_HOLD_ACTION.ALARM_DB]: {
    label: "Hold alarm DB lock",
    hint: "Holds a write lock on alarm_state.db, then rolls back",
    effect:
      "While held, alarm database writes fail after the 5 s busy timeout and are lost, " +
      "not queued; synchronous alarm module calls can freeze JS for up to 5 s.",
  },
  [LOCK_HOLD_ACTION.PRAYER_DB]: {
    label: "Hold prayer DB lock",
    hint: "Holds a write lock on nedaa.db, then rolls back",
    effect: "While held, every nedaa.db call, reads included, waits until the hold ends.",
  },
};

const ACTIONS = Object.values(LOCK_HOLD_ACTION);

// The App Group file-lock kill is iOS only, so Android runs nothing here.
const DevLockHoldBody = () => {
  const insets = useSafeAreaInsets();
  const state = useSyncExternalStore(lockHolder.subscribe, lockHolder.getState);
  const [secondsText, setSecondsText] = useState(String(LOCK_HOLD_DEFAULT_SECONDS));
  const seconds = parseHoldSeconds(secondsText);
  const isIOS = Platform.OS === PlatformType.IOS;
  const holding = state.status === LOCK_HOLD_STATUS.HOLDING;
  const stateLine = `State: ${describeLockHoldState(state)}`;

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
      <VStack gap="$4" paddingHorizontal="$4">
        <Text size="xl" bold accessibilityRole="header">
          Lock hold
        </Text>
        {isIOS ? (
          <>
            <Text color="$muted">
              Tap a hold, then send the app to the background before it ends.
            </Text>
            <VStack gap="$2">
              <Text>{`Seconds (1-${LOCK_HOLD_MAX_SECONDS})`}</Text>
              <Input
                value={secondsText}
                onChangeText={setSecondsText}
                keyboardType="number-pad"
                invalid={seconds === null}
                accessibilityLabel="Seconds to hold the lock"
              />
            </VStack>
            {ACTIONS.map((action) => {
              const disabled = holding || seconds === null;
              return (
                <VStack key={action} gap="$2">
                  <Button
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={ACTION_COPY[action].label}
                    accessibilityHint={ACTION_COPY[action].hint}
                    accessibilityState={{ disabled }}
                    onPress={() => {
                      if (seconds !== null) void lockHolder.hold(action, seconds);
                    }}>
                    <Button.Text>{ACTION_COPY[action].label}</Button.Text>
                  </Button>
                  <Text color="$muted">{ACTION_COPY[action].effect}</Text>
                </VStack>
              );
            })}
            <Text>{stateLine}</Text>
            <SpokenStatus message={state.status === LOCK_HOLD_STATUS.IDLE ? null : stateLine} />
          </>
        ) : (
          <Text>iOS only: this kill does not happen on Android, so nothing runs here.</Text>
        )}
      </VStack>
    </ScrollView>
  );
};

export default DevLockHoldBody;
