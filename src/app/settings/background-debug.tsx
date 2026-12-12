import { ScrollView } from "react-native";
import { useState, useEffect, useCallback } from "react";

import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ScreenHeader } from "@/components/ui/screen-header";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { TASK_RESULT } from "@/constants/BackgroundTask";
import { DEBUG_SCREEN } from "@/constants/DebugScreens";
import { OpaqueBackground } from "@/components/ui/background";

import * as BackgroundTask from "expo-background-task";
import { ExpoDiagnosticsModule } from "../../../modules/expo-diagnostics/src";
import * as TaskManager from "expo-task-manager";

import { BackgroundTaskLog, type TaskLogEntry } from "@/services/background-task-log";
import {
  BACKGROUND_REFRESH_TASK,
  executeBackgroundRefresh,
  registerBackgroundRefresh,
  unregisterBackgroundRefresh,
} from "@/tasks/backgroundRefresh";

// The two platforms name the background-task consumer type differently:
// `BackgroundTaskConsumer.kt` returns "expo-background-task", the Swift one "backgroundTask".
const BACKGROUND_TASK_TYPES = new Set(["expo-background-task", "backgroundTask"]);

const resultBadgeAction = (result: TaskLogEntry["result"]) => {
  switch (result) {
    case TASK_RESULT.SUCCESS:
      return "success";
    case TASK_RESULT.FAILED:
      return "error";
    case TASK_RESULT.SKIPPED:
      return "warning";
  }
};

const formatTimestamp = (iso: string): string => {
  try {
    const d = new Date(iso + "Z");
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
};

const BackgroundDebugScreen = () => {
  const [bgStatus, setBgStatus] = useState<string | null>(null);
  const [isRegistered, setIsRegistered] = useState<boolean | null>(null);
  const [consumerCount, setConsumerCount] = useState<number | null>(null);
  const [workerQueue, setWorkerQueue] = useState<string | null>(null);
  const [logs, setLogs] = useState<TaskLogEntry[]>([]);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const checkStatus = useCallback(async () => {
    try {
      const status = await BackgroundTask.getStatusAsync();
      const statusLabels: Record<number, string> = {
        [BackgroundTask.BackgroundTaskStatus.Available]: "available",
        [BackgroundTask.BackgroundTaskStatus.Restricted]: "restricted",
      };
      setBgStatus(statusLabels[status] ?? `unknown (${status})`);
    } catch {
      setBgStatus("error");
    }

    try {
      const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_REFRESH_TASK);
      setIsRegistered(registered);
    } catch {
      setIsRegistered(false);
    }

    // Background-task consumers registered for this app. The native scheduler runs one
    // task execution per consumer, so anything above 1 means the fan-out comes from a
    // duplicated consumer; 1 alongside repeated runs points at queued worker entries.
    try {
      const tasks = await TaskManager.getRegisteredTasksAsync();
      setConsumerCount(tasks.filter((task) => BACKGROUND_TASK_TYPES.has(task.taskType)).length);
    } catch {
      setConsumerCount(null);
    }

    // Unfinished worker entries under the background-task unique name. Entries appended
    // behind a running head sit in BLOCKED and run in order; several ENQUEUED or RUNNING
    // roots run together, and only that shape races the per-uid alarm ceiling.
    const queue = await ExpoDiagnosticsModule.readBackgroundWorkerQueue();
    if (queue.status === "ok") {
      const c = queue.counts;
      setWorkerQueue(`${c.unfinished} unfinished — ${c.enqueued}/${c.running}/${c.blocked}`);
    } else if (queue.status === "unsupported") {
      setWorkerQueue("n/a");
    } else {
      setWorkerQueue("read failed");
    }
  }, []);

  const loadLogs = useCallback(async () => {
    const entries = await BackgroundTaskLog.getRecentLogs(50);
    setLogs(entries);
  }, []);

  useEffect(() => {
    void (async () => {
      await Promise.all([checkStatus(), loadLogs()]);
    })();
  }, [checkStatus, loadLogs]);

  const handleToggleRegistration = async () => {
    try {
      if (isRegistered) {
        await unregisterBackgroundRefresh();
        setLastResult("Task unregistered");
      } else {
        const success = await registerBackgroundRefresh();
        setLastResult(success ? "Task registered" : "Registration failed");
      }
      await checkStatus();
    } catch (error) {
      setLastResult(`Error: ${error}`);
    }
  };

  const handleClearLogs = async () => {
    await BackgroundTaskLog.clearLogs();
    setLogs([]);
    setLastResult("Logs cleared");
  };

  const handleRefresh = async () => {
    await checkStatus();
    await loadLogs();
    setLastResult("Refreshed");
  };

  // Runs the task body directly, without the OS scheduler. This checks the
  // fetch-and-reschedule logic and writes the same log trail as a real run.
  const handleRunNow = async () => {
    setIsRunning(true);
    try {
      const result = await executeBackgroundRefresh();
      setLastResult(
        `Manual run finished: ${result === BackgroundTask.BackgroundTaskResult.Success ? "success" : "failed"}`
      );
    } catch (error) {
      setLastResult(`Manual run error: ${error}`);
    } finally {
      setIsRunning(false);
      await loadLogs();
    }
  };

  return (
    <OpaqueBackground>
      <ScreenHeader
        title={DEBUG_SCREEN.BACKGROUND.label}
        back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}>
        <VStack flex={1} padding="$4" gap="$3">
          {/* Status Card */}
          <Card>
            <VStack gap="$3">
              <Text size="lg" fontWeight="600" color="$typography">
                Background Task Status
              </Text>

              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Service availability: ${bgStatus ?? "checking"}`}>
                <Text color="$typography">Service Availability</Text>
                <Badge
                  action={
                    bgStatus === "available"
                      ? "success"
                      : bgStatus === "restricted"
                        ? "warning"
                        : "info"
                  }>
                  <Badge.Text>{bgStatus ?? "Checking..."}</Badge.Text>
                </Badge>
              </HStack>

              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Task registered: ${isRegistered === null ? "checking" : isRegistered ? "yes" : "no"}`}>
                <Text color="$typography">Task Registered</Text>
                <Badge
                  action={isRegistered === null ? "info" : isRegistered ? "success" : "warning"}>
                  <Badge.Text>
                    {isRegistered === null
                      ? "Checking..."
                      : isRegistered
                        ? "Registered"
                        : "Not Registered"}
                  </Badge.Text>
                </Badge>
              </HStack>

              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Background task consumers: ${consumerCount === null ? "unknown" : consumerCount}, expected 1`}>
                <Text color="$typography">Consumers</Text>
                <Badge
                  action={
                    consumerCount === null ? "info" : consumerCount === 1 ? "success" : "error"
                  }>
                  {/* The count carries "expected 1" in its own text: a red badge is not
                      readable on its own to a colour-insensitive eye. */}
                  <Badge.Text>
                    {consumerCount === null
                      ? "Unknown"
                      : consumerCount === 1
                        ? "1"
                        : `${consumerCount} — expected 1`}
                  </Badge.Text>
                </Badge>
              </HStack>

              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Worker queue: ${workerQueue ?? "unknown"}`}>
                <Text color="$typography">Worker queue</Text>
                {/* No pass/fail colour: the healthy depth here is not known, and a badge
                    that guesses would read as a verdict. The enqueued/running/blocked split
                    is what distinguishes a serial backlog from concurrent roots. */}
                <Badge action="info">
                  <Badge.Text>{workerQueue ?? "Unknown"}</Badge.Text>
                </Badge>
              </HStack>

              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Task name: ${BACKGROUND_REFRESH_TASK}`}>
                <Text color="$typography">Task Name</Text>
                <Badge action="info">
                  <Badge.Text>{BACKGROUND_REFRESH_TASK.split(".").pop()}</Badge.Text>
                </Badge>
              </HStack>
            </VStack>
          </Card>

          {/* Controls */}
          <Card>
            <VStack gap="$3">
              <Text size="lg" fontWeight="600" color="$typography">
                Controls
              </Text>

              <HStack gap="$2">
                <Button
                  flex={1}
                  intent={isRegistered ? "outline" : "primary"}
                  onPress={handleToggleRegistration}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isRegistered ? "Unregister background task" : "Register background task"
                  }>
                  <Button.Text>{isRegistered ? "Unregister" : "Register"}</Button.Text>
                </Button>
                <Button
                  intent="outline"
                  flex={1}
                  onPress={handleClearLogs}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all task logs">
                  <Button.Text>Clear Logs</Button.Text>
                </Button>
              </HStack>

              <Button
                onPress={handleRunNow}
                disabled={isRunning}
                accessibilityRole="button"
                accessibilityLabel="Run the background task now"
                accessibilityState={{ disabled: isRunning }}>
                <Button.Text>{isRunning ? "Running..." : "Run Task Now"}</Button.Text>
              </Button>

              <Button
                intent="outline"
                onPress={handleRefresh}
                accessibilityRole="button"
                accessibilityLabel="Refresh status and logs">
                <Button.Text>Refresh Status</Button.Text>
              </Button>
            </VStack>
          </Card>

          {/* Last Result */}
          {lastResult && (
            <Card backgroundColor="$backgroundMuted">
              <VStack gap="$2">
                <Text size="sm" fontWeight="600" color="$typography">
                  Last Result
                </Text>
                <Text size="sm" color="$typographySecondary">
                  {lastResult}
                </Text>
              </VStack>
            </Card>
          )}

          {/* Log List */}
          <Card>
            <VStack gap="$3">
              <HStack
                justifyContent="space-between"
                alignItems="center"
                accessibilityLabel={`Task logs: ${logs.length} entries`}>
                <Text size="lg" fontWeight="600" color="$typography">
                  Task Logs
                </Text>
                <Badge action="info">
                  <Badge.Text>{logs.length}</Badge.Text>
                </Badge>
              </HStack>

              {logs.length > 0 ? (
                <VStack gap="$2">
                  {logs.map((entry) => (
                    <VStack
                      key={entry.id}
                      gap="$1"
                      padding="$2"
                      backgroundColor="$backgroundMuted"
                      borderRadius="$2"
                      accessibilityLabel={`${entry.action}, ${entry.result}, ${formatTimestamp(entry.timestamp)}${entry.duration_ms != null ? `, ${entry.duration_ms}ms` : ""}`}>
                      <HStack justifyContent="space-between" alignItems="center">
                        <Text size="xs" color="$typographySecondary">
                          {formatTimestamp(entry.timestamp)}
                        </Text>
                        <Badge action={resultBadgeAction(entry.result)} size="sm">
                          <Badge.Text>{entry.result}</Badge.Text>
                        </Badge>
                      </HStack>

                      <Text size="sm" fontWeight="600" color="$typography">
                        {entry.action}
                      </Text>

                      {entry.details && (
                        <Text size="xs" color="$typographySecondary">
                          {entry.details}
                        </Text>
                      )}

                      {entry.duration_ms != null && (
                        <Text size="xs" color="$typographySecondary">
                          Duration: {entry.duration_ms}ms
                        </Text>
                      )}
                    </VStack>
                  ))}
                </VStack>
              ) : (
                <Text size="sm" color="$typographySecondary" fontStyle="italic">
                  No log entries yet
                </Text>
              )}
            </VStack>
          </Card>
        </VStack>
      </ScrollView>
    </OpaqueBackground>
  );
};

export default BackgroundDebugScreen;
