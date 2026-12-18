import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { withPersistWriteLog } from "@/utils/persistWriteLog";
import { LOG_EVENT, type LogEventSpec } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";

// Every event in LOG_EVENT gets each hostile value in every field and error,
// so an event added later is covered with no list to keep.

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
    writeSync = (text: string, options?: { append?: boolean }) =>
      mockFiles.set(this.name, options?.append ? (mockFiles.get(this.name) ?? "") + text : text);
    delete = () => mockFiles.delete(this.name);
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});

/** 21.4225 in Arabic-Indic digits, with the Arabic decimal separator. */
const ARABIC_LATITUDE = String.fromCodePoint(
  0x0662,
  0x0661,
  0x066b,
  0x0664,
  0x0662,
  0x0662,
  0x0665
);
const ARABIC_FRACTION = String.fromCodePoint(0x0664, 0x0662, 0x0662, 0x0665);

/** A hostile value, and the text it must never leave in a log. */
type Hostile = { label: string; value: unknown; leaks: string[] };

const HOSTILE: Hostile[] = [
  { label: "coordinates", value: "21.4225,39.8262", leaks: ["4225", "8262"] },
  { label: "a latitude", value: 21.4225, leaks: ["4225"] },
  { label: "a longitude", value: -39.8262, leaks: ["8262"] },
  {
    label: "an iOS file path",
    value: "/var/mobile/Containers/Data/Application/0A1B/Documents/notes.txt",
    leaks: ["/var/mobile", "containers", "documents", "notes.txt", "0a1b"],
  },
  {
    label: "an Android file path",
    value: "/data/user/0/dev.nedaa.android/files/notes.txt",
    leaks: ["/data/user", "nedaa.android", "notes.txt"],
  },
  { label: "a file address", value: "file:///private/var/x.json", leaks: ["file:", "x.json"] },
  {
    label: "a web address",
    value: "https://api.example.com/v1/times?lat=21.4225&city=Riyadh",
    leaks: ["https", "example.com", "lat=", "4225", "riyadh"],
  },
  {
    label: "a file address with spaces",
    value: "file:///private/var/mobile/Containers/Data/Application/X/tmp/Inbox/my mum fajr.mp3",
    leaks: ["inbox", "mum", "fajr"],
  },
  {
    label: "a file path with spaces",
    value: "/var/mobile/Library/Application Support/custom sounds/my mum.caf",
    leaks: ["custom sounds", "mum"],
  },
  {
    label: "a file path in single quotes",
    value: "File '/var/mobile/Library/custom sounds/my mum.caf' does not exist",
    leaks: ["/var/mobile", "custom", "sounds", "mum"],
  },
  {
    label: "a file path in double quotes",
    value: 'open "/data/user/0/dev.nedaa/files/a.txt"',
    leaks: ["/data/user", "nedaa", "a.txt"],
  },
  {
    label: "a file path in backticks",
    value: "read `~/Documents/my mum.txt` failed",
    leaks: ["documents", "mum"],
  },
  { label: "Arabic-Indic digits", value: ARABIC_LATITUDE, leaks: [ARABIC_FRACTION] },
  { label: "comma decimals", value: "at 21,4225 39,8262", leaks: ["4225", "8262"] },
  { label: "a four-digit run", value: "code 4821", leaks: ["4821"] },
  { label: "a concrete route", value: "/location/makkah", leaks: ["makkah"] },
];

/** An error that carries the value in every place an error holds text. */
const hostileError = (value: unknown): Error => {
  const text = String(value);
  const cause = Object.assign(new Error(`cause ${text}`), { code: value });
  const message = `failed for ${text} at ${text}`;
  const error = Object.assign(new Error(message, { cause }), {
    name: text,
    code: value,
    status: value,
  });
  error.stack = `${text}: ${message}\n    at load (${text}:1:2)\n    at ${text}\n${text}`;
  return error;
};

/** The value split into route-like segments, as `usePathname()` would give. */
const segmentsOf = (value: unknown): string[] =>
  String(value)
    .split(/[/\s]+/)
    .filter(Boolean);

/** Every declared field set to the value, plus one undeclared. */
const hostileFields = (event: LogEventSpec, value: unknown) =>
  Object.fromEntries([...Object.keys(event.fields), "place"].map((key) => [key, value]));

const writeEverything = (value: unknown): string => {
  mockFiles.clear();
  for (const event of Object.values(LOG_EVENT) as LogEventSpec[]) {
    // Past the types: the run-time checks are what is under test.
    const write = AppLogger.event as (e: LogEventSpec, f: object, error?: unknown) => void;
    write(event, hostileFields(event, value), hostileError(value));
    // A plain string and an object thrown in place of an Error.
    write(event, hostileFields(event, value), value);
    write(event, hostileFields(event, value), { message: String(value), code: value });
    write(event, hostileFields(event, segmentsOf(value)));
    // A spec of its own that borrows a real event's name.
    write({ ...event, fields: { place: { CITY: String(value) } } }, { place: String(value) });
  }
  AppLogger.flushAll();
  return [...mockFiles.values()].join("\n");
};

beforeAll(() => {
  for (const method of ["info", "warn", "error", "debug"] as const) {
    jest.spyOn(console, method).mockImplementation(() => {});
  }
});

it("writes every declared event", () => {
  const text = writeEverything("x");

  for (const { name } of Object.values(LOG_EVENT)) expect(text).toContain(name);
});

it.each(HOSTILE)("keeps $label out of every event", ({ value, leaks }) => {
  const text = writeEverything(value).toLowerCase();

  for (const leak of leaks) expect(text).not.toContain(leak.toLowerCase());
});

it("records a refused persist write without the serialized value or error text", async () => {
  mockFiles.clear();
  const privateValue = "private record title";
  const refusal = new Error(privateValue);
  const setItem = jest.fn().mockRejectedValue(refusal);
  const storage = withPersistWriteLog(PERSIST_STORE.UMRAH_GUIDE, {
    setItem,
    getItem: () => null,
    removeItem: jest.fn(),
  });

  await expect(storage.setItem(PERSIST_STORE.UMRAH_GUIDE, privateValue)).rejects.toBe(refusal);

  expect(setItem).toHaveBeenCalledWith(PERSIST_STORE.UMRAH_GUIDE, privateValue);
  const text = [...mockFiles.values()].join("\n");
  expect(text).toContain("persist.write_failed store=umrah-guide-storage count=1");
  expect(text).not.toContain(privateValue);
});
