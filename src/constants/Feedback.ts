import { Attachment, Report, type OutgoingAttachment } from "@/types/feedback";

export const FEEDBACK_IMAGE_LIMIT = 1;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const FEEDBACK_SCREENSHOT_ID = "feedback-screenshot";

export type FeedbackImage = OutgoingAttachment & {
  kind: typeof Attachment.IMAGE;
  body: { uri: string };
};

export const FEEDBACK_IMAGE_PICK = {
  PICKED: "picked",
  CANCELLED: "cancelled",
  REJECTED_TOO_LARGE: "rejected-too-large",
  REJECTED_UNSUPPORTED: "rejected-unsupported",
} as const;

export type FeedbackImagePickResult =
  | { status: typeof FEEDBACK_IMAGE_PICK.PICKED; image: FeedbackImage }
  | {
      status:
        | typeof FEEDBACK_IMAGE_PICK.CANCELLED
        | typeof FEEDBACK_IMAGE_PICK.REJECTED_TOO_LARGE
        | typeof FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED;
    };

/** Test ids of the feedback screen's spoken statuses. */
export const FEEDBACK_STATUS_ID = {
  OFFLINE: "feedback-status-offline",
} as const;

/** Test ids of the crash prompt's spoken statuses. */
export const CRASH_REPORT_STATUS_ID = {
  SENT: "crash-report-status-sent",
  FAILED: "crash-report-status-failed",
  OFFLINE: "crash-report-status-offline",
} as const;

/** The parts of the app a report can be about. */
export const FEEDBACK_AREA = {
  ALARMS: "alarms",
  PRAYER_TIMES: "prayer-times",
  QIBLA: "qibla",
  ATHKAR: "athkar",
  QURAN: "quran",
  WIDGETS: "widgets",
  UMRAH: "umrah",
  OTHER: "other",
} as const;

export type FeedbackArea = (typeof FEEDBACK_AREA)[keyof typeof FEEDBACK_AREA];

export const FEEDBACK_DRAFT_KEY = "feedback-draft-storage";

export const FEEDBACK_AREA_KEY: Record<FeedbackArea, string> = {
  [FEEDBACK_AREA.ALARMS]: "feedback.area.alarms",
  [FEEDBACK_AREA.PRAYER_TIMES]: "feedback.area.prayerTimes",
  [FEEDBACK_AREA.QIBLA]: "feedback.area.qibla",
  [FEEDBACK_AREA.ATHKAR]: "feedback.area.athkar",
  [FEEDBACK_AREA.QURAN]: "feedback.area.quran",
  [FEEDBACK_AREA.WIDGETS]: "feedback.area.widgets",
  [FEEDBACK_AREA.UMRAH]: "feedback.area.umrah",
  [FEEDBACK_AREA.OTHER]: "feedback.area.other",
};

export const FEEDBACK_AREA_UNSET = "unset";

export const FEEDBACK_KIND = {
  BUG: Report.BUG,
  FEATURE: Report.FEATURE,
  OTHER: Report.OTHER,
} as const;

export type FeedbackKind = (typeof FEEDBACK_KIND)[keyof typeof FEEDBACK_KIND];

export const FEEDBACK_KIND_COPY = {
  [FEEDBACK_KIND.BUG]: {
    title: "feedback.type.bug",
    body: "feedback.kind.bugBody",
    placeholder: "feedback.messagePlaceholder.bug",
    example: "feedback.example.bug",
    success: "feedback.success.bug",
  },
  [FEEDBACK_KIND.FEATURE]: {
    title: "feedback.type.feature",
    body: "feedback.kind.featureBody",
    placeholder: "feedback.messagePlaceholder.feature",
    example: "feedback.example.feature",
    success: "feedback.success.feature",
  },
  [FEEDBACK_KIND.OTHER]: {
    title: "feedback.type.other",
    body: "feedback.kind.otherBody",
    placeholder: "feedback.placeholder.other",
    example: null,
    success: "feedback.success.other",
  },
} as const satisfies Record<FeedbackKind, object>;

export const parseFeedbackArea = (value: unknown) =>
  Object.values(FEEDBACK_AREA).find((area) => area === value);
