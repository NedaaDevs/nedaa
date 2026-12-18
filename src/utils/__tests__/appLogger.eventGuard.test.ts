import { BOOKING_KIND, BOOKING_LOG_EVENT, BOOKING_REASON } from "@/constants/logEvents/booking";
import { AppLogger } from "@/utils/appLogger";

const mockFiles = new Map<string, string>();

jest.mock("expo-file-system", () => {
  class Directory {
    exists = true;
    create = () => undefined;
    list = () => [];
  }
  class File {
    name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create = () => mockFiles.set(this.name, "");
    textSync = () => mockFiles.get(this.name) ?? "";
    writeSync = (text: string) => mockFiles.set(this.name, text);
    delete = () => mockFiles.delete(this.name);
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});

const RUN_FAILED = { kind: BOOKING_KIND.PRAYER_TIMES, reason: BOOKING_REASON.LAUNCH };

describe("a logged event never throws to its caller", () => {
  beforeEach(() => {
    mockFiles.clear();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    AppLogger.flushAll();
  });

  test("an error that cannot be turned into text keeps the line, without the error", () => {
    // No prototype: `String(error)` throws.
    const unprintable = Object.create(null) as object;

    expect(() =>
      AppLogger.event(BOOKING_LOG_EVENT.ALERTS_RUN_FAILED, RUN_FAILED, unprintable)
    ).not.toThrow();
    AppLogger.flushAll();
    expect(mockFiles.get("notifications.log")).toContain(
      "alerts.run_failed kind=prayer_times reason=launch"
    );
  });
});
