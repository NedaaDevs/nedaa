// In-memory files: each file's size by its path.
const mockFiles = new Map<string, number>();
let mockFinishCopy: () => void = () => {};

jest.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(directory: string | { uri: string }, name?: string) {
      const base = typeof directory === "string" ? directory : directory.uri;
      this.uri = name === undefined ? base : `${base}/${name}`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri) ?? 0;
    }
    textSync() {
      return "";
    }
    create() {
      mockFiles.set(this.uri, 0);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    // Held open until the test lets it finish, so a second open can overlap it.
    copy(destination: File) {
      return new Promise<void>((resolve) => {
        mockFinishCopy = () => {
          mockFiles.set(destination.uri, 1_000);
          resolve();
        };
      });
    }
  }
  return { File, Paths: { document: { uri: "/doc" }, cache: { uri: "/cache" } } };
});
jest.mock("expo-asset", () => ({
  Asset: { loadAsync: jest.fn(async () => [{ localUri: "/bundle/cities-seed.db" }]) },
}));
jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: jest.fn(async (name: string) => ({
    getAllAsync: jest.fn(async () => []),
    closeAsync: jest.fn(async () => {
      mockEvents.push(`close ${name}`);
    }),
  })),
}));
jest.mock("@/utils/writeFileSync", () => ({ writeFileSync: jest.fn() }));
// Background time as expo-alarm gives it; the order of calls lands in
// mockEvents beside each connection's close.
const mockEvents: string[] = [];
const mockGiveTime = (name: string): number => {
  mockEvents.push(`begin ${name}`);
  return 1;
};
const mockBegin = jest.fn(mockGiveTime);
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  beginBackgroundWork: (name: string) => mockBegin(name),
  endBackgroundWork: () => mockEvents.push("end"),
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { Asset } from "expo-asset";
// eslint-disable-next-line import/first
import { CitiesDB, invalidateCitiesDb } from "@/services/cities-db";
// eslint-disable-next-line import/first
import { BACKGROUND_WORK_REFUSED } from "expo-alarm";
// eslint-disable-next-line import/first
import { CITIES_SEED_DB_NAME } from "@/constants/DB";
// eslint-disable-next-line import/first
import { TERRAIN_QUERY } from "@/constants/Terrain";

const flush = () => new Promise((resolve) => setImmediate(resolve));

// Opens the connection a read uses, letting a pending seed copy finish.
const openConnection = async () => {
  const reading = CitiesDB.findNearestCity(21.5, 39.2);
  await flush();
  mockFinishCopy();
  await reading;
};

beforeEach(async () => {
  await invalidateCitiesDb();
  mockEvents.length = 0;
  // A test's refusal must not reach the next test.
  mockBegin.mockReset().mockImplementation(mockGiveTime);
});

it("copies the seed once when a second open starts during the copy", async () => {
  const first = CitiesDB.findNearestCity(21.5, 39.2);
  await new Promise((resolve) => setImmediate(resolve));
  // A tier change detaches the opening connection; the next read reopens.
  const closed = invalidateCitiesDb();
  const second = CitiesDB.findNearestCity(21.5, 39.2);
  await new Promise((resolve) => setImmediate(resolve));

  mockFinishCopy();
  await Promise.all([first, second, closed]);

  expect(Asset.loadAsync).toHaveBeenCalledTimes(1);
});

// Closing the last WAL connection may checkpoint under an exclusive lock.
it("keeps background time while it closes the connection", async () => {
  await openConnection();
  mockEvents.length = 0;
  await expect(invalidateCitiesDb()).resolves.toBe(true);
  expect(mockEvents).toEqual(["begin CitiesDB.close", `close ${CITIES_SEED_DB_NAME}`, "end"]);
});

// The download unlinks the files on true: an open connection would SIGBUS.
it("keeps a connection whose close was refused for the next invalidate", async () => {
  await openConnection();
  mockEvents.length = 0;
  mockBegin.mockImplementationOnce((name) => {
    mockEvents.push(`begin ${name}`);
    return BACKGROUND_WORK_REFUSED;
  });
  await expect(invalidateCitiesDb()).resolves.toBe(false);
  expect(mockEvents).toEqual(["begin CitiesDB.close"]);
  await expect(invalidateCitiesDb()).resolves.toBe(true);
  expect(mockEvents).toContain(`close ${CITIES_SEED_DB_NAME}`);
});

it("closes a seed connection whose close was refused on the next invalidate", async () => {
  await openConnection();
  await CitiesDB.getPlaceTerrain({ kind: TERRAIN_QUERY.CITY, gid: 1 });
  mockEvents.length = 0;
  mockBegin.mockImplementation((name) => {
    mockEvents.push(`begin ${name}`);
    return name === "CitiesDB.seedClose" ? BACKGROUND_WORK_REFUSED : 1;
  });
  await expect(invalidateCitiesDb()).resolves.toBe(true);
  await flush();
  expect(mockEvents.filter((event) => event === `close ${CITIES_SEED_DB_NAME}`)).toHaveLength(1);
  mockBegin.mockImplementation((name) => {
    mockEvents.push(`begin ${name}`);
    return 1;
  });
  await expect(invalidateCitiesDb()).resolves.toBe(true);
  await flush();
  expect(mockEvents.filter((event) => event === `close ${CITIES_SEED_DB_NAME}`)).toHaveLength(2);
});

it("closes the seed connection inside background time", async () => {
  await openConnection();
  // Without a terrain column on the open pack, the lookup opens the seed.
  await CitiesDB.getPlaceTerrain({ kind: TERRAIN_QUERY.CITY, gid: 1 });
  mockEvents.length = 0;
  await invalidateCitiesDb();
  await flush();
  expect(mockBegin).toHaveBeenCalledWith("CitiesDB.seedClose");
  const closes = mockEvents.filter((event) => event === `close ${CITIES_SEED_DB_NAME}`);
  const ends = mockEvents.filter((event) => event === "end");
  expect(closes).toHaveLength(2);
  expect(ends).toHaveLength(2);
});
