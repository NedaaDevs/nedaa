import { LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";
import { installCrashHandler } from "@/utils/crashHandler";

jest.mock("expo-file-system", () => {
  class File {
    exists = true;
    create() {}
    writeSync() {}
  }
  class Directory {}
  return { File, Directory, Paths: { document: "/doc" } };
});

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ e: jest.fn() }), event: jest.fn(), flushAllSync: jest.fn() },
}));

type Handler = (error: Error, isFatal?: boolean) => void;

const installed = (): Handler => {
  let handler: Handler = () => {};
  jest.spyOn(ErrorUtils, "getGlobalHandler").mockReturnValue(undefined as never);
  jest.spyOn(ErrorUtils, "setGlobalHandler").mockImplementation((h) => {
    handler = h as Handler;
  });
  installCrashHandler();
  return handler;
};

it("logs a JS error as an event that says whether it was fatal", () => {
  const handle = installed();
  const fatal = new TypeError("boom");
  const recovered = new Error("guarded");

  handle(fatal, true);
  handle(recovered, false);

  expect(AppLogger.event).toHaveBeenCalledWith(LOG_EVENT.CRASH_JS_ERROR, { fatal: true }, fatal);
  expect(AppLogger.event).toHaveBeenCalledWith(
    LOG_EVENT.CRASH_JS_ERROR,
    { fatal: false },
    recovered
  );
  expect(AppLogger.flushAllSync).toHaveBeenCalled();
});
