import { useState, useSyncExternalStore } from "react";
import { Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OpaqueBackground } from "@/components/ui/background";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DEBUG_SCREEN } from "@/constants/DebugScreens";
import {
  LOCK_HOLD_ACTION,
  LOCK_HOLD_ACTION_NAME,
  LOCK_HOLD_DEFAULT_SECONDS,
  LOCK_HOLD_MAX_SECONDS,
  LOCK_HOLD_STATUS,
  type LockHoldAction,
} from "@/constants/DevLockHold";
import { PlatformType } from "@/enums/app";
import { lockHolder } from "@/services/dev-lock-hold";
import { describeLockHoldState, describeStuckAction, parseHoldSeconds } from "@/utils/lockHolder";

type ActionCopy = { label: string; hint: string; effect: string };

const labelOf = (action: LockHoldAction) => `Hold ${LOCK_HOLD_ACTION_NAME[action]} lock`;

export const LOCK_HOLD_ACTION_COPY: Readonly<Record<LockHoldAction, ActionCopy>> = {
  [LOCK_HOLD_ACTION.ALARM_DB]: {
    label: labelOf(LOCK_HOLD_ACTION.ALARM_DB),
    hint: "Holds a write lock on alarm_state.db, then rolls back",
    effect:
      "While held, alarm database writes fail after the 5 s busy timeout and are lost, " +
      "not queued; synchronous alarm module calls can freeze JS for up to 5 s.",
  },
  [LOCK_HOLD_ACTION.PRAYER_DB]: {
    label: labelOf(LOCK_HOLD_ACTION.PRAYER_DB),
    hint: "Holds a write lock on nedaa.db, then rolls back",
    effect: "While held, every in-app nedaa.db call, reads included, waits until the hold ends.",
  },
};

export const LOCK_HOLD_STUCK_HINT =
  "Unavailable: the rollback failed, so this database stays locked until relaunch";

const ACTIONS = Object.values(LOCK_HOLD_ACTION);

// The App Group file-lock kill is iOS only, so Android runs nothing here.
// The root layout's TopEdge pads the top inset; this screen pads the bottom.
const DevLockHoldBody = () => {
  const insets = useSafeAreaInsets();
  const state = useSyncExternalStore(lockHolder.subscribe, lockHolder.getState);
  const [secondsText, setSecondsText] = useState(String(LOCK_HOLD_DEFAULT_SECONDS));
  const seconds = parseHoldSeconds(secondsText);
  const isIOS = Platform.OS === PlatformType.IOS;
  const holding = state.status === LOCK_HOLD_STATUS.HOLDING;
  const stateLine = `State: ${describeLockHoldState(state)}`;

  return (
    <OpaqueBackground>
      <ScreenHeader
        title={DEBUG_SCREEN.LOCK_HOLD.label}
        back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <VStack gap="$4" padding="$4">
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
                const stuck = lockHolder.isStuck(action);
                const disabled = holding || seconds === null || stuck;
                return (
                  <VStack key={action} gap="$2">
                    <Button
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityLabel={LOCK_HOLD_ACTION_COPY[action].label}
                      accessibilityHint={
                        stuck ? LOCK_HOLD_STUCK_HINT : LOCK_HOLD_ACTION_COPY[action].hint
                      }
                      accessibilityState={{ disabled }}
                      onPress={() => {
                        if (seconds !== null) void lockHolder.hold(action, seconds);
                      }}>
                      <Button.Text>{LOCK_HOLD_ACTION_COPY[action].label}</Button.Text>
                    </Button>
                    <Text color="$muted">{LOCK_HOLD_ACTION_COPY[action].effect}</Text>
                    {stuck ? <Text>{describeStuckAction(action)}</Text> : null}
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
    </OpaqueBackground>
  );
};

export default DevLockHoldBody;
