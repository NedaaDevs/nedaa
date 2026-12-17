import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { z } from "zod";

import { QADA_WIDGET_OP } from "@/constants/Qada";
import { PlatformType } from "@/enums/app";
import { QadaDB } from "@/services/qada-db";
import { SNAPSHOT_DIR } from "@/services/widgetSnapshotFile";
import { AppLogger } from "@/utils/appLogger";

import type { QadaWidgetOp } from "@/services/qada-db";

const log = AppLogger.create("qada");

/** The journal QadaJournalFile.kt writes beside the snapshot; the app only reads it. */
export const QADA_WIDGET_OPS_FILE = `${SNAPSHOT_DIR}/qada-ops.json`;
/** QadaJournalJson.VERSION. */
export const QADA_WIDGET_OPS_VERSION = 1;

const OpSchema = z.object({
  id: z.number(),
  kind: z.enum(Object.values(QADA_WIDGET_OP)),
  at: z.number(),
  record: z.number().nullable().optional(),
});

const JournalSchema = z.object({
  version: z.literal(QADA_WIDGET_OPS_VERSION),
  ops: z.array(z.unknown()),
});

/** The journal's taps; an op this version does not know is left out. */
export const parseWidgetOps = (text: string): QadaWidgetOp[] => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const journal = JournalSchema.safeParse(json);
  if (!journal.success) return [];
  return journal.data.ops.flatMap((raw) => {
    const op = OpSchema.safeParse(raw);
    if (!op.success) return [];
    return [{ ...op.data, record: op.data.record ?? null }];
  });
};

const readJournal = (): string | null => {
  const file = new File(Paths.document, QADA_WIDGET_OPS_FILE);
  return file.exists ? file.textSync() : null;
};

// Writes the Android widget's taps into the database; true when the tables
// changed, so the caller reloads the store and reminders.
export const drainWidgetOps = async (read: () => string | null = readJournal): Promise<boolean> => {
  if (Platform.OS !== PlatformType.ANDROID) return false;
  try {
    const text = read();
    const ops = text ? parseWidgetOps(text) : [];
    if (ops.length === 0) return false;
    await QadaDB.initialize();
    return await QadaDB.applyWidgetOps(ops);
  } catch (error) {
    log.e("DB", "drainWidgetOps failed", error instanceof Error ? error : undefined);
    return false;
  }
};
