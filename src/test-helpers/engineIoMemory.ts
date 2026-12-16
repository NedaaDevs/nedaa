// An in-memory EngineIo over three real v0.7.0 pages, so every digest is the
// release's own. A file is its bytes by URI.
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { useSyncExternalStore } from "react";

import type {
  EngineDataService,
  EngineIo,
  createEngineData,
} from "@/services/quran-engine/engineData";
import type { EngineSource } from "@/services/quran-engine/engineManifest";
import type { QuranEngineData, QuranEngineFile } from "@/types/quran";

export const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const FIXTURES = path.join(__dirname, "../services/__tests__/fixtures/engine");

export const SAMPLE: Record<string, Buffer> = Object.fromEntries(
  ["001.qvp", "002.qvp", "604.qvp"].map((name) => [
    name,
    fs.readFileSync(path.join(FIXTURES, name)),
  ])
);
// The file list a zip of these entries publishes.
export const filesOf = (entries: Record<string, Buffer>): QuranEngineFile[] =>
  Object.entries(entries).map(([name, bytes]) => ({
    name,
    bytes: bytes.length,
    sha256: sha(bytes),
  }));
export const FILES: QuranEngineFile[] = filesOf(SAMPLE);
const ZIP = Buffer.from("engine-pages-v0.7.0.zip");

// A release of a version; a version published again carries another zip.
export const engineDataFor = (
  dataVersion: string,
  pages: Partial<QuranEngineData["pages"]> = {}
): QuranEngineData => ({
  dataVersion,
  pages: {
    url: `engine/${dataVersion}/pages.zip`,
    bytes: ZIP.length,
    sha256: sha(ZIP),
    files: FILES,
    ...pages,
  },
});

export const DOC = "file:///doc";
export const CACHE = "file:///cache";
export const MARKER = `${DOC}/quran-engine-installed.json`;
export const dirOf = (v: string) => `${DOC}/quran/engine/${v}`;
export const zipOf = (v: string) => `${CACHE}/engine-pages-${v}.zip`;

export const NEXT_MARKER = `${DOC}/quran-engine-installed.next.json`;
export const RESUME = `${DOC}/quran-engine-pages-resume.json`;
export const STAGED = `${DOC}/quran-engine-staged.json`;

// Starts from a copy of a disk when given one, as a new launch over it.
export const makeEngineIo = (disk?: Map<string, Buffer>) => {
  const files = new Map<string, Buffer>(disk);
  const calls = { download: 0, resumedFrom: [] as (string | null)[], removed: [] as string[] };
  const behaviour = {
    zipEntries: { ...SAMPLE } as Record<string, Buffer>,
    // The bytes a download writes.
    zipBytes: ZIP,
    // Folder renames that succeed before the one that throws; null for none.
    renamesBeforeFailure: null as number | null,
    // The next download stops part way, as on a pause.
    pauseNextDownload: false,
    // The next download runs until something pauses it.
    holdNextDownload: false,
    // The next download breaks off, as when the network drops.
    dropNextDownload: false,
    failNextUnzip: false,
    // The next folder list throws.
    failNextList: false,
    // Removing any of these throws.
    failRemoving: [] as string[],
    // Names the folder list adds, as a file system might hand them back.
    listedNames: [] as string[],
    // Paths match without case, as on the simulator's file system.
    foldCase: false,
  };
  // A path as the disk already spells it, when the disk ignores case.
  const spell = (uri: string): string => {
    if (!behaviour.foldCase) return uri;
    const wanted = uri.toLowerCase();
    for (const key of files.keys()) {
      const k = key.toLowerCase();
      if (k === wanted || k.startsWith(`${wanted}/`)) return key.slice(0, uri.length);
    }
    return uri;
  };
  const io: EngineIo = {
    documentDir: DOC,
    cacheDir: CACHE,
    exists: (raw) => {
      const uri = spell(raw);
      return files.has(uri) || [...files.keys()].some((k) => k.startsWith(`${uri}/`));
    },
    size: (uri) => files.get(spell(uri))?.length ?? 0,
    digest: async (uri) => {
      const bytes = files.get(spell(uri));
      if (!bytes) throw new Error(`no file ${uri}`);
      return sha(bytes);
    },
    readText: (uri) => files.get(spell(uri))?.toString("utf8") ?? null,
    writeText: (uri, text) => void files.set(spell(uri), Buffer.from(text, "utf8")),
    remove: (raw) => {
      calls.removed.push(raw);
      if (behaviour.failRemoving.includes(raw)) throw new Error(`cannot remove ${raw}`);
      // Resolves "..", as a real file system does.
      const uri = spell(`file://${path.posix.normalize(raw.replace("file://", ""))}`);
      for (const key of [...files.keys()]) {
        if (key === uri || key.startsWith(`${uri}/`)) files.delete(key);
      }
    },
    move: (from, to) => {
      const bytes = files.get(spell(from));
      if (!bytes) throw new Error(`no file ${from}`);
      files.delete(spell(to));
      files.set(spell(to), bytes);
      files.delete(spell(from));
    },
    // Fails on a missing folder or a name already taken, as the file systems do.
    renameFolder: (uri, name) => {
      if (behaviour.renamesBeforeFailure === 0) {
        behaviour.renamesBeforeFailure = null;
        throw new Error(`cannot rename ${uri}`);
      }
      if (behaviour.renamesBeforeFailure !== null) behaviour.renamesBeforeFailure -= 1;
      const to = `${uri.slice(0, uri.lastIndexOf("/"))}/${name}`;
      const under = (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`));
      if (under(to).length > 0) throw new Error(`${to} exists`);
      if (under(uri).length === 0) throw new Error(`no folder ${uri}`);
      for (const key of under(uri)) {
        files.set(`${to}${key.slice(uri.length)}`, files.get(key)!);
        files.delete(key);
      }
    },
    // A folder is any name with a file beneath it.
    listFolders: (uri) => {
      if (behaviour.failNextList) {
        behaviour.failNextList = false;
        throw new Error("cannot list");
      }
      const names = [...files.keys()].flatMap((key) => {
        if (!key.startsWith(`${uri}/`)) return [];
        const [name, ...below] = key.slice(uri.length + 1).split("/");
        return below.length > 0 ? [name] : [];
      });
      return [...new Set([...names, ...behaviour.listedNames])];
    },
    download: ({ dest, resumeState }) => {
      calls.download += 1;
      calls.resumedFrom.push(resumeState);
      if (behaviour.pauseNextDownload) {
        behaviour.pauseNextDownload = false;
        files.set(dest, behaviour.zipBytes.subarray(0, 5));
        return { done: Promise.resolve("resume-token"), pause: () => {} };
      }
      if (behaviour.dropNextDownload) {
        behaviour.dropNextDownload = false;
        files.set(dest, behaviour.zipBytes.subarray(0, 5));
        return { done: Promise.reject(new Error("network lost")), pause: () => {} };
      }
      if (behaviour.holdNextDownload) {
        behaviour.holdNextDownload = false;
        files.set(dest, behaviour.zipBytes.subarray(0, 5));
        let stop: (state: string) => void = () => {};
        const done = new Promise<string | null>((resolve) => {
          stop = resolve;
        });
        return { done, pause: () => stop("resume-token") };
      }
      files.set(dest, behaviour.zipBytes);
      return { done: Promise.resolve(null), pause: () => {} };
    },
    unzip: async (_zip, dir) => {
      const entries = Object.entries(behaviour.zipEntries);
      for (const [i, [name, bytes]] of entries.entries()) {
        if (behaviour.failNextUnzip && i === 1) {
          behaviour.failNextUnzip = false;
          throw new Error("disk full while unzipping");
        }
        files.set(`${spell(dir)}/${name}`, bytes);
      }
    },
  };
  return { io, files, calls, behaviour };
};

export const sourceFor = (data: QuranEngineData | null) => async (): Promise<EngineSource | null> =>
  data && { data, zipUrl: (zip) => `https://cdn.example/quran/${zip.url}` };

// A phone for hook tests: one memory file system, one engine service built
// lazily over it, and a network the test moves between Wi-Fi and mobile data.
export const mockEngineHarness = () => {
  let phone = makeEngineIo();
  let service: EngineDataService | null = null;
  let mobile = false;
  const listeners = new Set<() => void>();
  // The version the source publishes; a test moves it to offer an update.
  let published = "v0.7.0";
  const source = () => sourceFor(engineDataFor(published))();
  return {
    reset: () => {
      phone = makeEngineIo();
      service = null;
      mobile = false;
      published = "v0.7.0";
    },
    publish: (version: string) => {
      published = version;
    },
    service: (create: typeof createEngineData) => (service ??= create(phone.io, source)),
    source,
    calls: () => phone.calls,
    behaviour: () => phone.behaviour,
    setMobileData: (next: boolean) => {
      mobile = next;
      listeners.forEach((l) => l());
    },
    useMobileData: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          listeners.add(listener);
          return () => void listeners.delete(listener);
        },
        () => mobile
      ),
  };
};
