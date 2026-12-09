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
  openDatabaseAsync: jest.fn(async () => ({
    getAllAsync: jest.fn(async () => []),
    closeAsync: jest.fn(async () => {}),
  })),
}));
jest.mock("@/utils/writeFileSync", () => ({ writeFileSync: jest.fn() }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { Asset } from "expo-asset";
// eslint-disable-next-line import/first
import { CitiesDB, invalidateCitiesDb } from "@/services/cities-db";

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
