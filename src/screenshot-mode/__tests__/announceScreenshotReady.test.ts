import {
  SCREENSHOT_READY_FILE,
  SCREENSHOT_READY_LOG,
  SCREENSHOT_STAGE,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";

const mockFiles = new Map<string, string>();

jest.mock("expo-file-system", () => ({
  Paths: { document: "doc" },
  File: class {
    path: string;
    constructor(dir: string, name: string) {
      this.path = `${dir}/${name}`;
    }
    create() {}
    writeSync(content: string) {
      mockFiles.set(this.path, content);
    }
  },
}));

describe("announceScreenshotReady", () => {
  it("leaves the capture's token where the capture tool reads it", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});

    announceScreenshotReady({
      token: "t-1",
      screen: "qibla",
      locale: AppLocale.UR,
      stage: SCREENSHOT_STAGE.READY,
    });

    expect(JSON.parse(mockFiles.get(`doc/${SCREENSHOT_READY_FILE}`) ?? "")).toEqual({
      token: "t-1",
      screen: "qibla",
      locale: "ur",
      stage: SCREENSHOT_STAGE.READY,
    });
    expect(log).toHaveBeenCalledWith(`${SCREENSHOT_READY_LOG} t-1`);
    log.mockRestore();
  });

  it("names a film's later stage on the log line", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    announceScreenshotReady({
      token: "t-2",
      screen: "quran",
      locale: AppLocale.EN,
      stage: SCREENSHOT_STAGE.STEPS_DONE,
    });
    expect(log).toHaveBeenCalledWith(`${SCREENSHOT_READY_LOG} t-2 steps-done`);
    log.mockRestore();
  });

  it("puts the shot's clock on the log line for a tool that reads only the log", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    announceScreenshotReady({
      token: "t-3",
      screen: "prayer-times",
      locale: AppLocale.EN,
      stage: SCREENSHOT_STAGE.READY,
      clock: "10:46",
    });
    expect(log).toHaveBeenCalledWith(`${SCREENSHOT_READY_LOG} t-3 clock=10:46`);
    log.mockRestore();
  });
});
