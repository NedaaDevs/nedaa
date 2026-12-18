import * as Application from "expo-application";
import * as Device from "expo-device";
import { launchImageLibraryAsync } from "expo-image-picker";
import { File } from "expo-file-system";
import { Platform } from "react-native";

import {
  FEEDBACK_IMAGE_LIMIT,
  FEEDBACK_IMAGE_PICK,
  IMAGE_MAX_BYTES,
  type FeedbackImagePickResult,
} from "@/constants/Feedback";
import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { AppLogger, getInstallSource } from "@/utils/appLogger";
import {
  createFeedbackDraft,
  submitFeedbackReport,
  uploadFeedbackAttachment,
} from "@/api/feedback.api";
import {
  Attachment,
  type AppMeta,
  type CreateReportBody,
  type FeedbackTier,
  type OutgoingAttachment,
  type ReportType,
} from "@/types/feedback";

interface LogReportOptions {
  domains?: string[];
  category?: string;
  description?: string;
  /** An area's own section, put ahead of the bundle. */
  preface?: string;
}

export interface SubmitFeedbackInput {
  type: ReportType;
  message?: string;
  area?: string;
  contact?: string;
  attachments?: OutgoingAttachment[];
  // Reused across retries of the same report so the backend dedupes instead of duplicating.
  clientKey?: string;
}

export interface FeedbackReceipt {
  id: string;
  tier: FeedbackTier;
}

// UTF-8 byte length without TextEncoder (not guaranteed in Hermes). Surrogate pairs count as 4.
export const utf8ByteLength = (s: string): number => {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
};

// v4 UUID for the create idempotency key. Not a security token — Math.random entropy is fine.
export const generateClientKey = (): string =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

export const buildAppMeta = (): AppMeta => ({
  version: Application.nativeApplicationVersion ?? "unknown",
  build: Application.nativeBuildVersion ?? "unknown",
  platform: Platform.OS === PlatformType.IOS ? PlatformType.IOS : PlatformType.ANDROID,
  osVersion: String(Platform.Version),
  device: Device.modelName ?? undefined,
  source: getInstallSource(),
  locale: i18n.language,
});

// Build a text/plain log-bundle attachment from the on-device logger.
export const buildLogAttachment = async ({
  preface,
  ...opts
}: LogReportOptions = {}): Promise<OutgoingAttachment> => {
  const bundle = await AppLogger.buildReport(opts);
  const text = preface ? `${preface}\n\n${bundle}` : bundle;
  return { kind: Attachment.LOGS, mime: "text/plain", bytes: utf8ByteLength(text), body: text };
};

/** Opens the share sheet with a built log bundle as a file. */
export const shareLogAttachment = (attachment: OutgoingAttachment): Promise<void> =>
  AppLogger.shareText(String(attachment.body), "report");

// Image is the only user-media kind allowed at the basic tier (video requires attestation).
const EXT_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".heic": "image/heic",
  ".webp": "image/webp",
};

const IMAGE_MIMES = Object.values(EXT_MIME);

export const readFeedbackImageSize = (uri: string): number => {
  try {
    const file = new File(uri);
    return file.exists ? (file.size ?? 0) : 0;
  } catch {
    return 0;
  }
};

export const pickImageAttachment = async (): Promise<FeedbackImagePickResult> => {
  const result = await launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    allowsMultipleSelection: FEEDBACK_IMAGE_LIMIT > 1,
    selectionLimit: FEEDBACK_IMAGE_LIMIT,
  });
  if (result.canceled) return { status: FEEDBACK_IMAGE_PICK.CANCELLED };

  const asset = result.assets[0];
  if (!asset) return { status: FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED };

  const bytes = readFeedbackImageSize(asset.uri);
  if (!Number.isFinite(bytes) || bytes <= 0)
    return { status: FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED };

  const mime = asset.mimeType ?? EXT_MIME[new File(asset.uri).extension.toLowerCase()];
  if (!IMAGE_MIMES.includes(mime)) return { status: FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED };
  if (bytes > IMAGE_MAX_BYTES) return { status: FEEDBACK_IMAGE_PICK.REJECTED_TOO_LARGE };

  return {
    status: FEEDBACK_IMAGE_PICK.PICKED,
    image: { kind: Attachment.IMAGE, mime, bytes, body: { uri: asset.uri } },
  };
};

// One operation to the caller: onProgress reports a single 0→1 track across create/upload/submit.
// Uploads map to slots by index (backend presigns in the order sent).
export const submitFeedback = async (
  input: SubmitFeedbackInput,
  onProgress?: (fraction: number) => void
): Promise<FeedbackReceipt> => {
  const attachments = input.attachments ?? [];
  const message = input.message?.trim();
  const contact = input.contact?.trim();

  const body: CreateReportBody = {
    type: input.type,
    message: message || undefined,
    area: input.area,
    contact: contact ? { value: contact } : undefined,
    app: buildAppMeta(),
    attachments: attachments.length
      ? attachments.map(({ kind, mime, bytes }) => ({ kind, mime, bytes }))
      : undefined,
    clientKey: input.clientKey ?? generateClientKey(),
  };

  onProgress?.(0.05);
  const draft = await createFeedbackDraft(body);
  onProgress?.(0.15);

  const total = draft.uploads.length;
  let done = 0;
  await Promise.all(
    draft.uploads.map((slot, index) =>
      uploadFeedbackAttachment(slot, attachments[index]).then(() => {
        done += 1;
        onProgress?.(0.15 + 0.75 * (done / Math.max(total, 1)));
      })
    )
  );

  onProgress?.(0.9);
  await submitFeedbackReport(draft.id, draft.submitToken);
  onProgress?.(1);
  return { id: draft.id, tier: draft.tier };
};
