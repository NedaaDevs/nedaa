const mockCreate = jest.fn();
const mockUpload = jest.fn();
const mockSubmit = jest.fn();
const mockShareText = jest.fn();
const mockFileInfo = jest.fn();

// Lazy wrappers so the bindings resolve at call-time (feedback.ts imports these at module load,
// before the mock fns above are assigned via import hoisting).
jest.mock("@/api/feedback.api", () => ({
  createFeedbackDraft: (...a: unknown[]) => mockCreate(...a),
  uploadFeedbackAttachment: (...a: unknown[]) => mockUpload(...a),
  submitFeedbackReport: (...a: unknown[]) => mockSubmit(...a),
}));

jest.mock("expo-application", () => ({
  nativeApplicationVersion: "2.9.4",
  nativeBuildVersion: "100",
}));
jest.mock("expo-device", () => ({ modelName: "iPhone 15" }));
jest.mock("expo-file-system", () => ({ File: jest.fn(() => mockFileInfo()) }));
jest.mock("react-native", () => ({ Platform: { OS: "ios", Version: "17.0" } }));
jest.mock("@/localization/i18n", () => ({ language: "en" }));
jest.mock("@/utils/appLogger", () => ({
  getInstallSource: () => "App Store",
  AppLogger: {
    buildReport: async () => "LOG BUNDLE TEXT",
    shareText: (...a: unknown[]) => mockShareText(...a),
  },
}));

// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import {
  submitFeedback,
  buildAppMeta,
  buildLogAttachment,
  generateClientKey,
  pickImageAttachment,
  shareLogAttachment,
} from "@/services/feedback";
// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import { Attachment, Report } from "@/types/feedback";

// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import { FEEDBACK_IMAGE_PICK, IMAGE_MAX_BYTES } from "@/constants/Feedback";

const { launchImageLibraryAsync } = jest.requireMock("expo-image-picker");

describe("pickImageAttachment", () => {
  const asset = { uri: "file:///cache/screenshot.png", mimeType: "image/png" };

  beforeEach(() => {
    launchImageLibraryAsync.mockReset().mockResolvedValue({ canceled: false, assets: [asset] });
    mockFileInfo.mockReset().mockReturnValue({ exists: true, size: IMAGE_MAX_BYTES });
  });

  it("returns the selected image at the size limit", async () => {
    await expect(pickImageAttachment()).resolves.toEqual({
      status: FEEDBACK_IMAGE_PICK.PICKED,
      image: {
        kind: Attachment.IMAGE,
        mime: asset.mimeType,
        bytes: IMAGE_MAX_BYTES,
        body: { uri: asset.uri },
      },
    });
  });

  it("reports cancellation", async () => {
    launchImageLibraryAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickImageAttachment()).resolves.toEqual({ status: FEEDBACK_IMAGE_PICK.CANCELLED });
  });

  it("rejects an oversized image", async () => {
    mockFileInfo.mockReturnValue({ exists: true, size: IMAGE_MAX_BYTES + 1 });
    await expect(pickImageAttachment()).resolves.toEqual({
      status: FEEDBACK_IMAGE_PICK.REJECTED_TOO_LARGE,
    });
  });

  it("rejects an unsupported type", async () => {
    launchImageLibraryAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ ...asset, mimeType: "image/gif" }],
    });
    await expect(pickImageAttachment()).resolves.toEqual({
      status: FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED,
    });
  });

  it.each([
    ["empty", () => mockFileInfo.mockReturnValue({ exists: true, size: 0 })],
    [
      "unreadable",
      () =>
        mockFileInfo.mockImplementation(() => {
          throw new Error("file unreadable");
        }),
    ],
  ])("rejects an %s file", async (_reason, prepare) => {
    prepare();
    await expect(pickImageAttachment()).resolves.toEqual({
      status: FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED,
    });
  });

  it("propagates picker errors", async () => {
    const error = new Error("picker failed");
    launchImageLibraryAsync.mockRejectedValueOnce(error);
    await expect(pickImageAttachment()).rejects.toBe(error);
  });
});

const draft = (uploads: unknown[] = []) => ({
  id: "r1",
  submitToken: "tok",
  tier: "basic",
  uploads,
});

describe("submitFeedback", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockUpload.mockReset();
    mockSubmit.mockReset();
    mockUpload.mockResolvedValue(undefined);
    mockSubmit.mockResolvedValue(undefined);
  });

  it("creates, uploads each attachment to its slot, then submits", async () => {
    const slot = {
      attachmentId: "a1",
      url: "https://r2/put",
      headers: { "Content-Type": "text/plain" },
    };
    mockCreate.mockResolvedValue(draft([slot]));
    const attachment = { kind: Attachment.LOGS, mime: "text/plain", bytes: 10, body: "x" };

    const receipt = await submitFeedback({
      type: Report.BUG,
      message: "  hi  ",
      contact: "  a@b.com  ",
      area: "alarms",
      attachments: [attachment],
    });

    expect(receipt).toEqual({ id: "r1", tier: "basic" });
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "bug",
        message: "hi",
        area: "alarms",
        contact: { value: "a@b.com" },
        attachments: [{ kind: "logs", mime: "text/plain", bytes: 10 }],
        app: expect.objectContaining({
          version: "2.9.4",
          build: "100",
          platform: "ios",
          osVersion: "17.0",
          device: "iPhone 15",
          source: "App Store",
          locale: "en",
        }),
        clientKey: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
        ),
      })
    );
    expect(mockUpload).toHaveBeenCalledWith(slot, attachment);
    expect(mockSubmit).toHaveBeenCalledWith("r1", "tok");
  });

  it("skips uploads and sends no attachments field when there are none", async () => {
    mockCreate.mockResolvedValue(draft([]));
    await submitFeedback({ type: Report.FEATURE, message: "an idea" });

    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockCreate.mock.calls[0][0].attachments).toBeUndefined();
  });

  it("normalizes a whitespace-only message and absent contact to undefined", async () => {
    mockCreate.mockResolvedValue(draft([]));
    await submitFeedback({ type: Report.OTHER, message: "   " });

    const body = mockCreate.mock.calls[0][0];
    expect(body.message).toBeUndefined();
    expect(body.contact).toBeUndefined();
  });

  it("propagates a create failure without uploading or submitting", async () => {
    mockCreate.mockRejectedValue(new Error("503"));
    await expect(submitFeedback({ type: Report.CRASH })).rejects.toThrow("503");
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockSubmit).not.toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("buildAppMeta reads version/build/source from the app", () => {
    expect(buildAppMeta()).toEqual({
      version: "2.9.4",
      build: "100",
      platform: "ios",
      osVersion: "17.0",
      device: "iPhone 15",
      source: "App Store",
      locale: "en",
    });
  });

  it("buildLogAttachment returns a text/plain logs attachment sized in UTF-8 bytes", async () => {
    const a = await buildLogAttachment();
    expect(a.kind).toBe("logs");
    expect(a.mime).toBe("text/plain");
    expect(a.body).toBe("LOG BUNDLE TEXT");
    expect(a.bytes).toBe(15);
  });

  it("buildLogAttachment puts the area's section before the bundle", async () => {
    const a = await buildLogAttachment({ preface: "AREA SECTION" });
    expect(a.body).toBe("AREA SECTION\n\nLOG BUNDLE TEXT");
  });

  it("shareLogAttachment names the file once, with no repeated prefix", async () => {
    await shareLogAttachment({ kind: Attachment.LOGS, mime: "text/plain", bytes: 3, body: "log" });
    expect(mockShareText).toHaveBeenCalledWith("log", "report");
  });

  it("generateClientKey produces a v4 UUID", () => {
    expect(generateClientKey()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });
});
