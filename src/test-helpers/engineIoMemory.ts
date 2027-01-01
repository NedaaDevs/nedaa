// An in-memory EngineIo over three real v0.7.0 pages, so every digest is the
// release's own. A file is its bytes by URI.
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { useSyncExternalStore } from "react";

import { ENGINE_FORMAT } from "@/constants/QuranEngine";
import type {
  EngineDataService,
  EngineIo,
  MushafChoice,
  createEngineData,
} from "@/services/quran-engine/engineData";
import type { EngineSource } from "@/services/quran-engine/engineManifest";
import type {
  QuranEngineData,
  QuranEngineFile,
  QuranEngineOrnaments,
  QuranEnginePages,
} from "@/types/quran";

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
// The 1405 print's release: the same names over other pages, in its own zip.
export const SAMPLE_1405: Record<string, Buffer> = {
  "001.qvp": SAMPLE["002.qvp"],
  "002.qvp": SAMPLE["604.qvp"],
  "604.qvp": SAMPLE["001.qvp"],
};
const ZIP_1405 = Buffer.from("engine-1405-pages.zip");
const url1405 = (version: string) => `engine-1405/${version}/pages.zip`;
const is1405 = (url: string) => url.startsWith(`${CDN}/engine-1405/`);

const CDN = "https://cdn.example/quran";
// What the CDN holds beside the zips: file lists and ornament files, by URL.
const lists = new Map<string, Buffer>();
const ornamentFiles = new Map<string, Buffer>();

// A release of a version; a version published again carries another zip.
export const engineDataFor = (
  version: string,
  { files = FILES, ...zip }: Partial<QuranEnginePages> & { files?: QuranEngineFile[] } = {},
  ornaments: QuranEngineOrnaments | null = null,
  pages1405: QuranEnginePages | null = null
): QuranEngineData & { pages: QuranEnginePages } => {
  const list = Buffer.from(JSON.stringify(files));
  const url = `engine/${version}/${sha(list).slice(0, 8)}.files.json`;
  lists.set(`${CDN}/${url}`, list);
  return {
    pages: {
      version,
      url: `engine/${version}/pages.zip`,
      bytes: ZIP.length,
      sha256: sha(ZIP),
      fileList: { url, bytes: list.length, sha256: sha(list) },
      ...zip,
    },
    pages1405,
    ornaments,
  };
};

// The 1405 pages of a version, as the source publishes them beside the 1441.
export const pages1405For = (version: string): QuranEnginePages =>
  engineDataFor(version, {
    files: filesOf(SAMPLE_1405),
    url: url1405(version),
    bytes: ZIP_1405.length,
    sha256: sha(ZIP_1405),
  }).pages;

// An ornament file of a version, on the CDN.
export const ornamentsFor = (version: string): QuranEngineOrnaments => {
  const bytes = Buffer.from(`${ENGINE_FORMAT.ORNAMENTS} ornaments ${version}`);
  const url = `engine/${version}/ornaments.qvo`;
  ornamentFiles.set(`${CDN}/${url}`, bytes);
  return { version, url, bytes: bytes.length, sha256: sha(bytes) };
};

export const DOC = "file:///doc";
export const CACHE = "file:///cache";
export const MARKER = `${DOC}/quran-engine-installed.json`;
export const dirOf = (v: string) => `${DOC}/quran/engine/${v}`;
export const zipOf = (v: string) => `${CACHE}/engine-pages-${v}.zip`;

export const NEXT_MARKER = `${DOC}/quran-engine-installed.next.json`;
export const RESUME = `${DOC}/quran-engine-pages-resume.json`;
export const STAGED = `${DOC}/quran-engine-staged.json`;
// The 1405 print's own folder and records, beside the 1441 print's.
export const MARKER_1405 = `${DOC}/quran-engine-1405-installed.json`;
export const dir1405Of = (v: string) => `${DOC}/quran/engine-1405/${v}`;
export const ORNAMENTS_MARKER = `${DOC}/quran-engine-ornaments.json`;
export const ORNAMENTS_DIR = `${DOC}/quran/engine-ornaments`;

// Starts from a copy of a disk when given one, as a new launch over it.
export const makeEngineIo = (disk?: Map<string, Buffer>) => {
  const files = new Map<string, Buffer>(disk);
  const calls = {
    // Zips only; file lists and ornament files are counted apart.
    download: 0,
    lists: 0,
    ornaments: 0,
    resumedFrom: [] as (string | null)[],
    removed: [] as string[],
  };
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
    // The next file lists break off, as when the network drops.
    dropLists: 0,
    // The next file lists run until something pauses them.
    holdLists: 0,
    // The next ornament files break off, or arrive with other bytes.
    dropOrnaments: 0,
    damageOrnaments: 0,
    // The next ornament file runs until something pauses it.
    holdNextOrnaments: false,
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
    listFiles: (uri) =>
      [...files.keys()].flatMap((key) => {
        const name = key.slice(uri.length + 1);
        return key.startsWith(`${uri}/`) && !name.includes("/") ? [name] : [];
      }),
    download: ({ url, dest, resumeState }) => {
      const whole = (bytes: Buffer) => {
        files.set(dest, bytes);
        return { done: Promise.resolve(null), pause: () => {} };
      };
      const broken = () => {
        files.set(dest, Buffer.from("part"));
        return { done: Promise.reject(new Error("network lost")), pause: () => {} };
      };
      const held = () => {
        files.set(dest, Buffer.from("part"));
        let stop: (state: string) => void = () => {};
        const done = new Promise<string | null>((resolve) => {
          stop = resolve;
        });
        return { done, pause: () => stop("resume-token") };
      };
      const list = lists.get(url);
      if (list) {
        calls.lists += 1;
        if (behaviour.dropLists > 0) {
          behaviour.dropLists -= 1;
          return broken();
        }
        if (behaviour.holdLists > 0) {
          behaviour.holdLists -= 1;
          return held();
        }
        return whole(list);
      }
      const ornaments = ornamentFiles.get(url);
      if (ornaments) {
        calls.ornaments += 1;
        if (behaviour.holdNextOrnaments) {
          behaviour.holdNextOrnaments = false;
          return held();
        }
        if (behaviour.dropOrnaments > 0) {
          behaviour.dropOrnaments -= 1;
          return broken();
        }
        if (behaviour.damageOrnaments > 0) {
          behaviour.damageOrnaments -= 1;
          return whole(Buffer.alloc(ornaments.length));
        }
        return whole(ornaments);
      }
      const zip = is1405(url) ? ZIP_1405 : behaviour.zipBytes;
      calls.download += 1;
      calls.resumedFrom.push(resumeState);
      if (behaviour.pauseNextDownload) {
        behaviour.pauseNextDownload = false;
        files.set(dest, zip.subarray(0, 5));
        return { done: Promise.resolve("resume-token"), pause: () => {} };
      }
      if (behaviour.dropNextDownload) {
        behaviour.dropNextDownload = false;
        return broken();
      }
      if (behaviour.holdNextDownload) {
        behaviour.holdNextDownload = false;
        return held();
      }
      return whole(zip);
    },
    unzip: async (zip, dir) => {
      const own1405 = files.get(spell(zip))?.equals(ZIP_1405);
      const entries = Object.entries(own1405 ? SAMPLE_1405 : behaviour.zipEntries);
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
  data && { data, assetUrl: (asset) => `${CDN}/${asset.url}` };

// A phone for hook tests: one memory file system, one engine service built
// lazily over it, and a network the test moves between Wi-Fi and mobile data.
export const mockEngineHarness = () => {
  let phone = makeEngineIo();
  let service: EngineDataService | null = null;
  let mobile = false;
  const listeners = new Set<() => void>();
  // The version the source publishes; a test moves it to offer an update.
  let published = "v0.7.0";
  let ornaments: QuranEngineOrnaments | null = null;
  let offers1405 = false;
  const source = () => {
    const pages1405 = offers1405 ? pages1405For(published) : null;
    return sourceFor(engineDataFor(published, {}, ornaments, pages1405))();
  };
  return {
    reset: () => {
      phone = makeEngineIo();
      service = null;
      mobile = false;
      published = "v0.7.0";
      ornaments = null;
      offers1405 = false;
    },
    publish: (version: string) => {
      published = version;
    },
    publishOrnaments: (version: string) => {
      ornaments = ornamentsFor(version);
    },
    publish1405: () => {
      offers1405 = true;
    },
    service: (create: typeof createEngineData, choice?: MushafChoice) =>
      (service ??= create(phone.io, source, choice)),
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
