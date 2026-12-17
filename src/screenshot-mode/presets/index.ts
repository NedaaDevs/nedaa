import type { ScreenshotScreenKey, StaticScreenshotScreenKey } from "@/constants/Screenshot";
import { prayerTimesPresets, type PrayerTimesSeed } from "@/screenshot-mode/presets/prayer-times";
import {
  reliableAlarmsPresets,
  type ReliableAlarmsSeed,
} from "@/screenshot-mode/presets/reliable-alarms";
import { athkarPresets, type AthkarSeed } from "@/screenshot-mode/presets/athkar";
import { qiblaPresets, type QiblaSeed } from "@/screenshot-mode/presets/qibla";
import { qadaPresets, type QadaSeed } from "@/screenshot-mode/presets/qada";
import { quranPresets, type QuranSeed } from "@/screenshot-mode/presets/quran";
import {
  athkarWithAudioPresets,
  type AthkarWithAudioSeed,
} from "@/screenshot-mode/presets/athkar-with-audio";
import { toolsPresets, type ToolsSeed } from "@/screenshot-mode/presets/tools";
import { umrahPresets, type UmrahSeed } from "@/screenshot-mode/presets/umrah";
import { staticPresets, type StaticSeed } from "@/screenshot-mode/presets/static";
import {
  hijriCalendarPresets,
  type HijriCalendarSeed,
} from "@/screenshot-mode/presets/hijri-calendar";
import {
  quranListeningPresets,
  type QuranListeningSeed,
} from "@/screenshot-mode/presets/quran-listening";

export type PresetMap = {
  "prayer-times": PrayerTimesSeed;
  "reliable-alarms": ReliableAlarmsSeed;
  "alarm-challenge": ReliableAlarmsSeed;
  athkar: AthkarSeed;
  qibla: QiblaSeed;
  qada: QadaSeed;
  "qada-batches": QadaSeed;
  quran: QuranSeed;
  "athkar-with-audio": AthkarWithAudioSeed;
  tools: ToolsSeed;
  umrah: UmrahSeed;
  "quran-listening": QuranListeningSeed;
  "hijri-calendar": HijriCalendarSeed;
} & { [K in StaticScreenshotScreenKey]: StaticSeed };

export const presets: { [K in ScreenshotScreenKey]: Record<string, PresetMap[K]> } = {
  "prayer-times": prayerTimesPresets,
  "reliable-alarms": reliableAlarmsPresets,
  // The same ringing alarm, captured after its main button opens the task.
  "alarm-challenge": reliableAlarmsPresets,
  athkar: athkarPresets,
  qibla: qiblaPresets,
  qada: qadaPresets,
  // The same seeds, drawn on the ledger's own page.
  "qada-batches": qadaPresets,
  quran: quranPresets,
  "athkar-with-audio": athkarWithAudioPresets,
  tools: toolsPresets,
  umrah: umrahPresets,
  "quran-listening": quranListeningPresets,
  "hijri-calendar": hijriCalendarPresets,
  settings: staticPresets,
  "settings-appearance": staticPresets,
  "settings-language": staticPresets,
  "settings-text-size": staticPresets,
  "settings-hijri": staticPresets,
  "settings-privacy": staticPresets,
};

export function getPreset<K extends ScreenshotScreenKey>(
  screen: K,
  seed: string
): PresetMap[K] | null {
  const entry = presets[screen][seed];
  return entry === undefined ? null : (entry as PresetMap[K]);
}
