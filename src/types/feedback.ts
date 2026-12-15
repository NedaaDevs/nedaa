import type { PlatformTypeValue } from "@/enums/app";

export const Report = {
  CRASH: "crash",
  BUG: "bug",
  FEATURE: "feature",
  OTHER: "other",
} as const;
export type ReportType = (typeof Report)[keyof typeof Report];

export const Attachment = {
  LOGS: "logs",
  IMAGE: "image",
  VIDEO: "video",
} as const;
export type AttachmentKind = (typeof Attachment)[keyof typeof Attachment];

export const Tier = {
  BASIC: "basic",
  ATTESTED: "attested",
} as const;
export type FeedbackTier = (typeof Tier)[keyof typeof Tier];

/** Where a send stands, from the first tap to its answer. */
export const SEND_STATUS = {
  IDLE: "idle",
  SUBMITTING: "submitting",
  SUCCESS: "success",
  ERROR: "error",
} as const;
export type SendStatus = (typeof SEND_STATUS)[keyof typeof SEND_STATUS];

export interface AppMeta {
  version: string;
  build: string;
  platform: PlatformTypeValue;
  osVersion: string;
  device?: string;
  source?: string;
  locale?: string;
}

// Attachment descriptor sent in the create body (metadata only — bytes is the size).
export interface AttachmentInput {
  kind: AttachmentKind;
  mime: string;
  bytes: number;
}

// Attachment carrying the actual payload to PUT to R2, plus its create-body metadata.
// `body` is inline text (logs) or a local file reference (picked media, streamed by uploadAsync).
export interface OutgoingAttachment extends AttachmentInput {
  body: string | { uri: string };
}

export interface CreateReportBody {
  type: ReportType;
  message?: string;
  area?: string;
  contact?: { value: string };
  app: AppMeta;
  attachments?: AttachmentInput[];
  clientKey: string;
}

export interface UploadSlot {
  attachmentId: string;
  url: string;
  headers?: Record<string, string>;
}

export interface CreateReportResponse {
  id: string;
  submitToken: string;
  tier: FeedbackTier;
  uploads: UploadSlot[];
}
