import { LOG_EVENT } from "@/constants/LogEvents";
import { QuranDownloadKind, QuranDownloadStep } from "@/enums/quranLogging";
import { AppLogger } from "@/utils/appLogger";
import { DownloadStatus } from "@/enums/quran";
import { createEngineData, type EngineIo } from "@/services/quran-engine/engineData";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";
import {
  CACHE,
  DOC,
  FILES,
  MARKER,
  NEXT_MARKER,
  RESUME,
  SAMPLE,
  STAGED,
  dirOf,
  engineDataFor,
  filesOf,
  makeEngineIo,
  ornamentsFor,
  sha,
  sourceFor,
  zipOf,
} from "@/test-helpers/engineIoMemory";

jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: jest.fn(),
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

const waitUntil = async (done: () => boolean) => {
  for (let turn = 0; turn < 50 && !done(); turn += 1) await Promise.resolve();
  expect(done()).toBe(true);
};

// One phone whose source publishes a version the test can move.
const updatablePhone = () => {
  const made = makeEngineIo();
  let published = "v0.6.0";
  const engine = createEngineData(made.io, () => sourceFor(engineDataFor(published))());
  const publish = (version: string) => {
    published = version;
  };
  const markerVersion = () => JSON.parse(made.files.get(MARKER)?.toString() ?? "null")?.dataVersion;
  return { ...made, engine, publish, markerVersion };
};

describe("EngineData updates", () => {
  it("offers nothing while the source publishes the installed version", async () => {
    const { engine, calls } = updatablePhone();
    await engine.start();
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.NONE,
    });
    await engine.start();
    expect(calls.download).toBe(1);
  });

  it("reports a newer version as waiting, with the installed pages in use", async () => {
    const { engine, publish } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.WAITING,
    });
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.6.0")}/001.qvp`);
  });

  it("installs the update into its own folder and swaps the marker at the end", async () => {
    const { engine, publish, behaviour, io, calls, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    behaviour.holdNextDownload = true;
    const running = engine.start();
    await waitUntil(() => calls.download === 2);
    // While it downloads, the reader stays on the installed pages.
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.RUNNING,
    });
    expect(markerVersion()).toBe("v0.6.0");
    engine.suspend();
    await running;
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.WAITING,
    });

    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
      update: EngineUpdate.NONE,
    });
    expect(markerVersion()).toBe("v0.7.0");
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
  });

  it("keeps the installed data working when the update fails a file check", async () => {
    const { engine, publish, behaviour, io, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    const [first] = Object.keys(behaviour.zipEntries);
    behaviour.zipEntries = { ...behaviour.zipEntries, [first]: Buffer.from("damaged") };
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.NONE,
    });
    expect(markerVersion()).toBe("v0.6.0");
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.6.0")}/001.qvp`);
    expect(io.exists(`${dirOf("v0.6.0")}/001.qvp`)).toBe(true);
    expect(io.exists(dirOf("v0.7.0"))).toBe(false);
    // Not offered again until the app starts anew.
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
  });

  it("keeps the installed data when the update cannot unzip", async () => {
    const { engine, publish, behaviour, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    behaviour.failNextUnzip = true;
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
    });
    expect(markerVersion()).toBe("v0.6.0");
  });

  it("waits again when an update's download breaks off, and finishes it later", async () => {
    const { engine, publish, behaviour, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    behaviour.dropNextDownload = true;
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
      update: EngineUpdate.WAITING,
    });
    expect((await engine.status()).update).toBe(EngineUpdate.WAITING);
    expect(markerVersion()).toBe("v0.6.0");

    await engine.start();
    expect(markerVersion()).toBe("v0.7.0");
  });

  it("leaves an update for the next launch after three broken downloads", async () => {
    const { engine, publish, behaviour, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    for (let i = 0; i < 3; i += 1) {
      behaviour.dropNextDownload = true;
      await engine.start();
    }
    expect(engine.snapshot().update).toBe(EngineUpdate.NONE);
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    expect(markerVersion()).toBe("v0.6.0");
  });
});

describe("EngineData while pages are open", () => {
  // Each page's letter layer and tajweed entries.
  const LETTERS = Object.fromEntries(
    ["001", "002", "604"].flatMap((page) => [
      [`${page}.qvl`, Buffer.from(`${page} letters`)],
      [`${page}.tajweed.json`, Buffer.from("[]")],
    ])
  );
  const withLetters = (dataVersion: string) => {
    return engineDataFor(dataVersion, { files: [...FILES, ...filesOf(LETTERS)] });
  };
  const phone = () => {
    const made = makeEngineIo();
    made.behaviour.zipEntries = { ...SAMPLE, ...LETTERS };
    let published = "v0.6.0";
    const source = () => sourceFor(withLetters(published))();
    const publish = (version: string) => {
      published = version;
    };
    return { ...made, engine: createEngineData(made.io, source), source, publish };
  };

  it("keeps a page and its letters on one version when an update lands", async () => {
    const { io, engine, source, publish } = phone();
    await engine.start();
    const page = engine.pageUri(1);
    const letters = engine.lettersUri(1);
    expect(page).toBe(`${dirOf("v0.6.0")}/001.qvp`);
    expect(letters).toBe(`${dirOf("v0.6.0")}/001.qvl`);

    publish("v0.7.0");
    await engine.start();
    expect(engine.snapshot().dataVersion).toBe("v0.7.0");
    // The open pages read on from their own folder until the next launch.
    expect(engine.pageUri(1)).toBe(page);
    expect(engine.lettersUri(1)).toBe(letters);
    expect(engine.hasTajweed()).toBe(true);
    expect(io.exists(page)).toBe(true);
    expect(letters && io.exists(letters)).toBe(true);

    const next = createEngineData(io, source);
    expect(await next.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
    expect(next.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
    expect(next.lettersUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvl`);
  });
  it("leaves a version the open pages read from to the next launch", async () => {
    const { io, calls, behaviour, engine, source, publish } = phone();
    await engine.start();
    const page = engine.pageUri(1);
    publish("v0.7.0");
    await engine.start();

    // The source goes back to the version on screen.
    publish("v0.6.0");
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    const downloads = calls.download;
    behaviour.failNextUnzip = true;
    await engine.start();
    expect(calls.download).toBe(downloads);
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(io.exists(page)).toBe(true);

    const next = createEngineData(io, source);
    expect((await next.status()).update).toBe(EngineUpdate.WAITING);
  });
});

describe("EngineData at launch", () => {
  // Pages installed for an engine that read another page format.
  const oldFormatPhone = async (format?: string) => {
    const made = makeEngineIo();
    await createEngineData(made.io, sourceFor(engineDataFor("v0.8.0"))).start();
    const { format: _, ...kept } = JSON.parse(made.files.get(MARKER)!.toString());
    made.files.set(MARKER, Buffer.from(JSON.stringify({ ...kept, ...(format && { format }) })));
    return made;
  };

  it.each([undefined, "qvp1"])(
    "reads pages of the format %s as not downloaded, and frees their space",
    async (format) => {
      const { io, calls } = await oldFormatPhone(format);
      const engine = createEngineData(io, sourceFor(engineDataFor("v1.1.0")));
      expect(await engine.status()).toMatchObject({
        status: DownloadStatus.IDLE,
        dataVersion: null,
      });
      expect(engine.pageUri(1)).toBe("");
      expect(io.exists(dirOf("v0.8.0"))).toBe(false);

      await engine.start();
      expect(calls.download).toBe(2);
      expect(engine.snapshot()).toMatchObject({
        status: DownloadStatus.COMPLETE,
        dataVersion: "v1.1.0",
      });
    }
  );

  it("frees an old format's pages at the next launch when a removal fails", async () => {
    const { io, behaviour } = await oldFormatPhone();
    behaviour.failRemoving = [dirOf("v0.8.0")];
    await createEngineData(io, sourceFor(null)).status();
    expect(io.exists(dirOf("v0.8.0"))).toBe(true);
    behaviour.failRemoving = [];
    await createEngineData(io, sourceFor(null)).status();
    expect(io.exists(dirOf("v0.8.0"))).toBe(false);
    expect(io.exists(MARKER)).toBe(false);
  });

  it("drops a release staged in another format", async () => {
    const { io, files } = await oldFormatPhone();
    files.set(STAGED, files.get(MARKER)!);
    const engine = createEngineData(io, sourceFor(engineDataFor("v1.1.0")));
    await engine.start();
    expect(engine.pageUri(1)).toBe(`${dirOf("v1.1.0")}/001.qvp`);
    expect(files.has(STAGED)).toBe(false);
  });

  it("checks the installed files once a launch", async () => {
    const made = makeEngineIo();
    const source = sourceFor(engineDataFor("v0.7.0"));
    await createEngineData(made.io, source).start();

    let sizes = 0;
    const io: EngineIo = {
      ...made.io,
      size: (uri) => {
        sizes += 1;
        return made.io.size(uri);
      },
    };
    const launch = createEngineData(io, source);
    await launch.status();
    await launch.start();
    await launch.status();
    expect(sizes).toBe(FILES.length);
  });

  it("keeps a new marker a launch could not move when a later update fails", async () => {
    const made = makeEngineIo();
    await createEngineData(made.io, sourceFor(engineDataFor("v0.7.0"))).start();
    // The only whole marker is the new one: the move over the old one failed.
    const whole = made.files.get(MARKER);
    expect(whole).toBeDefined();
    if (whole) made.files.set(NEXT_MARKER, whole);
    made.files.delete(MARKER);

    const io: EngineIo = {
      ...made.io,
      move: () => {
        throw new Error("cannot move");
      },
    };
    made.behaviour.failNextUnzip = true;
    const launch = createEngineData(io, sourceFor(engineDataFor("v0.8.0")));
    await launch.start();
    expect(launch.snapshot().dataVersion).toBe("v0.7.0");
    expect(made.files.has(NEXT_MARKER)).toBe(true);

    const next = createEngineData(made.io, sourceFor(engineDataFor("v0.7.0")));
    expect(await next.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
  });
});

describe("EngineData after a kill during an update", () => {
  type Disk = Map<string, Buffer>;
  // The disk at each point an update can be killed.
  const killPoints = async () => {
    const made = makeEngineIo();
    let published = "v0.6.0";
    const source = () => sourceFor(engineDataFor(published))();
    await createEngineData(made.io, source).start();
    published = "v0.7.0";

    const disks: Record<string, Disk> = {};
    const copy = (): Disk => new Map(made.files);
    const io: EngineIo = {
      ...made.io,
      unzip: async (zip, dir) => {
        disks["after the download"] = copy();
        await made.io.unzip(zip, dir);
        const half = copy();
        half.delete(`${dir}/604.qvp`);
        disks["mid unzip"] = half;
      },
      writeText: (uri, text) => {
        if (uri === NEXT_MARKER) {
          disks["after the check"] = copy();
          made.io.writeText(uri, text.slice(0, 20));
          disks["mid marker write"] = copy();
        }
        made.io.writeText(uri, text);
        if (uri === NEXT_MARKER) disks["after the marker write"] = copy();
      },
      move: (from, to) => {
        // Both platforms delete the target before the move.
        const torn = copy();
        torn.delete(to);
        disks["mid marker move"] = torn;
        made.io.move(from, to);
        disks["before the old folder goes"] = copy();
      },
    };
    await createEngineData(io, source).start();
    return { disks, source };
  };

  const EXPECTED: Record<string, string> = {
    "after the download": "v0.6.0",
    "mid unzip": "v0.6.0",
    "after the check": "v0.6.0",
    "mid marker write": "v0.6.0",
    "after the marker write": "v0.7.0",
    "mid marker move": "v0.7.0",
    "before the old folder goes": "v0.7.0",
  };

  it("reads the new marker when moving it over the old one fails at launch", async () => {
    const { disks, source } = await killPoints();
    const made = makeEngineIo(disks["mid marker move"]);
    const io: EngineIo = {
      ...made.io,
      move: () => {
        throw new Error("cannot move");
      },
    };
    const launch = createEngineData(io, source);

    expect(await launch.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(launch.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
  });

  it.each(Object.entries(EXPECTED))(
    "opens one whole version when killed %s",
    async (point, version) => {
      const { disks, source } = await killPoints();
      const disk = disks[point];
      expect(disk).toBeDefined();
      const { io, files } = makeEngineIo(disk);
      const launch = createEngineData(io, source);

      expect(await launch.status()).toMatchObject({
        status: DownloadStatus.COMPLETE,
        dataVersion: version,
      });
      for (const f of FILES) expect(io.size(`${dirOf(version)}/${f.name}`)).toBe(f.bytes);
      expect(launch.pageUri(1)).toBe(`${dirOf(version)}/001.qvp`);

      // The update then completes, leaving one version and one marker.
      await launch.start();
      expect(launch.snapshot()).toMatchObject({
        status: DownloadStatus.COMPLETE,
        dataVersion: "v0.7.0",
      });
      expect(files.has(NEXT_MARKER)).toBe(false);
      expect(JSON.parse(files.get(MARKER)?.toString() ?? "null")?.dataVersion).toBe("v0.7.0");
      expect(io.listFolders(`${DOC}/quran/engine`)).toContain("v0.7.0");
    }
  );
});

describe("EngineData", () => {
  it("stays idle and quiet while the server publishes no engine data", async () => {
    const { io, files } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(null));
    await engine.start();
    expect((await engine.status()).status).toBe(DownloadStatus.IDLE);
    expect(files.size).toBe(0);
  });

  it("marks the data installed only after every file's SHA-256 matched", async () => {
    const { io, files } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();

    const state = await engine.status();
    expect(state.status).toBe(DownloadStatus.COMPLETE);
    expect(state.dataVersion).toBe("v0.7.0");
    expect(JSON.parse(files.get(MARKER)!.toString()).files).toEqual(FILES);
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
    expect(engine.pageUri(604)).toBe(`${dirOf("v0.7.0")}/604.qvp`);
    // The zip goes once the files are in place.
    expect([...files.keys()].some((k) => k.startsWith(CACHE))).toBe(false);
  });

  it("refuses a damaged file and keeps no marker", async () => {
    const { io, files, behaviour } = makeEngineIo();
    behaviour.zipEntries["002.qvp"] = Buffer.from(SAMPLE["002.qvp"]).fill(0, 0, 1);
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();

    expect((await engine.status()).status).toBe(DownloadStatus.ERROR);
    expect(files.has(MARKER)).toBe(false);
    expect(io.exists(dirOf("v0.7.0"))).toBe(false);
  });

  it("resumes from where it paused after a relaunch", async () => {
    const { io, calls, behaviour } = makeEngineIo();
    behaviour.pauseNextDownload = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect((await engine.status()).status).toBe(DownloadStatus.PAUSED);

    const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    expect((await relaunched.status()).status).toBe(DownloadStatus.PAUSED);
    await relaunched.start();
    expect(calls.resumedFrom).toEqual([null, "resume-token"]);
    expect((await relaunched.status()).status).toBe(DownloadStatus.COMPLETE);
  });

  it("drops a paused download of an older version and fetches the newer one", async () => {
    const { io, files, calls, behaviour } = makeEngineIo();
    behaviour.pauseNextDownload = true;
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    expect(files.has(zipOf("v0.6.0"))).toBe(true);

    const moved = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await moved.start();
    expect(calls.resumedFrom).toEqual([null, null]);
    expect(files.has(zipOf("v0.6.0"))).toBe(false);
    expect((await moved.status()).dataVersion).toBe("v0.7.0");
  });

  it("removes the older version's folder once the newer one is installed", async () => {
    const { io, files } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    expect(io.exists(`${dirOf("v0.6.0")}/001.qvp`)).toBe(true);

    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(JSON.parse(files.get(MARKER)!.toString()).dataVersion).toBe("v0.7.0");
    expect(files.has(zipOf("v0.7.0"))).toBe(false);
  });

  it("keeps the older version and its marker when the newer one fails to install", async () => {
    const { io, files, behaviour } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();

    behaviour.failNextUnzip = true;
    const upgrade = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await upgrade.start();
    // The reader goes on with the older data, read from its marker.
    expect(await upgrade.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.6.0",
    });
    expect(upgrade.pageUri(1)).toBe(`${dirOf("v0.6.0")}/001.qvp`);
    expect(io.exists(dirOf("v0.7.0"))).toBe(false);
    expect(io.exists(`${dirOf("v0.6.0")}/001.qvp`)).toBe(true);
    expect(JSON.parse(files.get(MARKER)!.toString()).dataVersion).toBe("v0.6.0");
  });

  it("removes a version folder a killed install left, once another version is installed", async () => {
    const { io, files, calls } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    files.set(`${dirOf("v0.6.5")}/001.qvp`, Buffer.from("half"));
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(io.exists(dirOf("v0.6.5"))).toBe(false);
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(calls.removed).not.toContain(dirOf("v0.7.0"));
  });

  it("leaves files and folders that are not version folders under the engine root", async () => {
    const { io, files, calls, behaviour } = makeEngineIo();
    const root = `${DOC}/quran/engine`;
    const kept = [`${root}/notes.txt`, `${root}/.cache/a.bin`, `${DOC}/quran/other/a.bin`];
    kept.forEach((uri) => files.set(uri, Buffer.from("x")));
    behaviour.listedNames = ["..", "../..", "", ".", "v1/../.."];
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    kept.forEach((uri) => expect(files.has(uri)).toBe(true));
    // No unsafe listed name becomes part of a removed path.
    const unsafe = calls.removed.filter((uri) => uri.startsWith(`${root}/`) && uri.includes("/."));
    expect(unsafe).toEqual([]);
    expect(calls.removed).not.toContain(root);
    expect(calls.removed).not.toContain(`${root}/`);
  });

  it("stays installed when listing the version folders throws", async () => {
    const { io, files, behaviour } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    // The launch's own tidy lists first; the throw comes after the install.
    await engine.status();
    files.set(`${dirOf("v0.6.5")}/001.qvp`, Buffer.from("half"));
    behaviour.failNextList = true;
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    // The replaced version goes without the list; the stray waits for the next install.
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
    expect(io.exists(dirOf("v0.6.5"))).toBe(true);
  });

  it("goes on removing leftovers when one removal throws, and stays installed", async () => {
    const { io, files, behaviour } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    files.set(`${dirOf("v0.6.5")}/001.qvp`, Buffer.from("half"));
    behaviour.failRemoving = [`${CACHE}/engine-pages-v0.7.0.zip`, dirOf("v0.6.0")];
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(JSON.parse(files.get(MARKER)!.toString()).dataVersion).toBe("v0.7.0");
    expect(io.exists(dirOf("v0.6.5"))).toBe(false);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
  });

  it("keeps the data when a new version differs only in case, on a disk that ignores case", async () => {
    const { io, files, behaviour } = makeEngineIo();
    behaviour.foldCase = true;
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
    await engine.start();
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "V0.7.0",
    });
    // One folder under the old spelling holds the live data.
    expect(files.has(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(io.exists(engine.pageUri(1))).toBe(true);
  });

  it("keeps the data when a version that differs only in case fails, on a disk that ignores case", async () => {
    const { io, files, behaviour } = makeEngineIo();
    behaviour.foldCase = true;
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    behaviour.failNextUnzip = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
    await engine.start();
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(JSON.parse(files.get(MARKER)!.toString()).dataVersion).toBe("v0.7.0");
    expect(files.has(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(io.exists(engine.pageUri(1))).toBe(true);
  });

  it("removes the older spelling once a case variant installs, on a disk that keeps case", async () => {
    const { io, files } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
    await engine.start();
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "V0.7.0",
    });
    expect(io.exists(dirOf("v0.7.0"))).toBe(false);
    expect(files.has(`${dirOf("V0.7.0")}/001.qvp`)).toBe(true);
  });

  it.each([false, true])(
    "keeps every spelling when the listing throws after a case variant installs (case-blind: %s)",
    async (foldCase) => {
      const { io, files, behaviour } = makeEngineIo();
      behaviour.foldCase = foldCase;
      await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
      const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
      await engine.status();
      behaviour.failNextList = true;
      await engine.start();
      expect(await engine.status()).toMatchObject({
        status: DownloadStatus.COMPLETE,
        dataVersion: "V0.7.0",
      });
      expect(files.has(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
      expect(io.exists(engine.pageUri(1))).toBe(true);
    }
  );

  it("removes a failed case variant's own folder, on a disk that keeps case", async () => {
    const { io, files, behaviour } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
    behaviour.failNextUnzip = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
    await engine.start();
    expect(await engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(io.exists(dirOf("V0.7.0"))).toBe(false);
    expect(files.has(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(JSON.parse(files.get(MARKER)!.toString()).dataVersion).toBe("v0.7.0");
  });

  it.each([false, true])(
    "keeps the installed data when a case variant fails and the listing throws (case-blind: %s)",
    async (foldCase) => {
      const { io, files, behaviour } = makeEngineIo();
      behaviour.foldCase = foldCase;
      await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();
      behaviour.failNextUnzip = true;
      const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
      await engine.status();
      behaviour.failNextList = true;
      await engine.start();
      expect(await engine.status()).toMatchObject({
        status: DownloadStatus.COMPLETE,
        dataVersion: "v0.7.0",
      });
      expect(files.has(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
      expect(io.exists(engine.pageUri(1))).toBe(true);
    }
  );

  it("finishes from the downloaded zip after unzipping failed, leaving no partial folder", async () => {
    const { io, calls, behaviour } = makeEngineIo();
    behaviour.failNextUnzip = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect((await engine.status()).status).toBe(DownloadStatus.ERROR);
    expect(io.exists(dirOf("v0.7.0"))).toBe(false);

    const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await relaunched.start();
    expect(calls.download).toBe(1);
    expect((await relaunched.status()).status).toBe(DownloadStatus.COMPLETE);
  });

  it("repairs an older install with missing files by installing the newer data", async () => {
    const { io, files } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.6.0"))).start();
    files.delete(`${dirOf("v0.6.0")}/604.qvp`);

    const repair = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await repair.start();
    expect((await repair.status()).dataVersion).toBe("v0.7.0");
    expect(io.exists(dirOf("v0.6.0"))).toBe(false);
  });

  describe("tajweed", () => {
    const installed = async () => {
      const made = makeEngineIo();
      const engine = createEngineData(made.io, sourceFor(engineDataFor("v0.7.0")));
      await engine.start();
      return { ...made, engine };
    };

    it("gives a page's letter layer only when the data carries one", async () => {
      const { files, engine } = await installed();
      files.set(`${dirOf("v0.7.0")}/002.qvl`, Buffer.from("qvl"));

      expect(engine.lettersUri(2)).toBe(`${dirOf("v0.7.0")}/002.qvl`);
      expect(engine.lettersUri(1)).toBeUndefined();
    });

    it("reads a page's tajweed entries", async () => {
      const { files, engine } = await installed();
      const entries = [
        ["1:2:1", 0, "b", "green"],
        ["1:2:2", 1, 0, "silent"],
      ];
      files.set(`${dirOf("v0.7.0")}/001.tajweed.json`, Buffer.from(JSON.stringify(entries)));

      expect(engine.tajweedEntries(1)).toEqual(entries);
    });

    it("reads a page's words from the folder its pages come from", async () => {
      const { files, engine } = await installed();
      files.set(
        `${dirOf("v0.7.0")}/001.words.json`,
        Buffer.from(JSON.stringify({ "1:2:1": { qpc: "ٱلۡحَمۡدُ" } }))
      );

      expect(engine.pageWords(1).get("1:2:1")).toBe("ٱلۡحَمۡدُ");
    });

    it("gives no words when the words file cannot be read", async () => {
      const { io, engine } = await installed();
      const { readText } = io;
      jest.spyOn(io, "readText").mockImplementation((uri) => {
        if (uri.endsWith("001.words.json")) throw new Error("read failed");
        return readText(uri);
      });

      expect(engine.pageWords(1).size).toBe(0);
    });

    it("gives no words before any data is installed", () => {
      const engine = createEngineData(makeEngineIo().io, sourceFor(null));

      expect(engine.pageWords(1).size).toBe(0);
    });

    // The release with a letter layer and entries beside every page.
    const installedWithTajweed = async (skip?: string) => {
      const made = makeEngineIo();
      const extra = Object.fromEntries(
        ["001", "002", "604"]
          .flatMap((page) => [`${page}.qvl`, `${page}.tajweed.json`])
          .filter((name) => name !== skip)
          .map((name) => [name, Buffer.from(`${name} bytes`)])
      );
      made.behaviour.zipEntries = { ...SAMPLE, ...extra };
      const data = engineDataFor("v0.8.0", { files: [...FILES, ...filesOf(extra)] });
      const engine = createEngineData(made.io, sourceFor(data));
      await engine.start();
      return { ...made, engine };
    };

    it("says the installed data carries tajweed when every page has its set", async () => {
      const { engine } = await installedWithTajweed();

      expect(engine.hasTajweed()).toBe(true);
    });

    it("says the installed data has no tajweed when it carries none", async () => {
      const { engine } = await installed();

      expect(engine.hasTajweed()).toBe(false);
    });

    it("says the installed data has no tajweed when a page lacks its set", async () => {
      const { engine } = await installedWithTajweed("604.tajweed.json");

      expect(engine.hasTajweed()).toBe(false);
    });

    it("reads the marker again after a read that failed", async () => {
      const { files, engine } = await installedWithTajweed();
      const marker = files.get(MARKER);
      files.set(MARKER, Buffer.from("not json"));

      expect(engine.hasTajweed()).toBe(false);

      if (marker) files.set(MARKER, marker);
      expect(engine.hasTajweed()).toBe(true);
    });

    it("says nothing carries tajweed before any data is installed", () => {
      const engine = createEngineData(makeEngineIo().io, sourceFor(null));

      expect(engine.hasTajweed()).toBe(false);
    });

    it("looks for a page's letter layer once per installed version", async () => {
      const { io, files, engine } = await installed();
      files.set(`${dirOf("v0.7.0")}/002.qvl`, Buffer.from("qvl"));
      const exists = jest.spyOn(io, "exists");

      engine.lettersUri(2);
      engine.lettersUri(2);

      expect(exists.mock.calls.filter(([uri]) => uri.endsWith("002.qvl"))).toHaveLength(1);
    });

    it("parses a page's entries once while the page stays near", async () => {
      const { io, files, engine } = await installed();
      files.set(`${dirOf("v0.7.0")}/001.tajweed.json`, Buffer.from('[["1:2:1", 0, "b", "green"]]'));
      const readText = jest.spyOn(io, "readText");

      expect(engine.tajweedEntries(1)).toBe(engine.tajweedEntries(1));

      expect(readText.mock.calls.filter(([uri]) => uri.endsWith("001.tajweed.json"))).toHaveLength(
        1
      );
    });

    it("gives no entries for a missing or malformed file", async () => {
      const { files, engine } = await installed();
      files.set(`${dirOf("v0.7.0")}/002.tajweed.json`, Buffer.from('[["1:1:1", 0, "b", "pink"]]'));

      expect(engine.tajweedEntries(1)).toEqual([]);
      expect(engine.tajweedEntries(2)).toEqual([]);
    });
  });

  it("reads installed data offline", async () => {
    const { io } = makeEngineIo();
    await createEngineData(io, sourceFor(engineDataFor("v0.7.0"))).start();

    const offline = createEngineData(io, sourceFor(null));
    const state = await offline.status();
    expect(state.status).toBe(DownloadStatus.COMPLETE);
    expect(offline.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
  });

  it("treats a missing file as not installed and downloads again", async () => {
    const { io, files, calls } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    files.delete(`${dirOf("v0.7.0")}/604.qvp`);

    const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    expect((await relaunched.status()).status).toBe(DownloadStatus.IDLE);
    await relaunched.start();
    expect(calls.download).toBe(2);
    expect((await relaunched.status()).status).toBe(DownloadStatus.COMPLETE);
  });

  it("removes every engine file but the reader's hold", async () => {
    const { io, files } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    await engine.remove();
    expect([...files.keys()]).toEqual([`${DOC}/quran-engine-held.json`]);
    expect((await engine.status()).status).toBe(DownloadStatus.IDLE);
  });

  it("never reaches outside its folder from a tampered marker", async () => {
    const { io, files } = makeEngineIo();
    files.set(`${DOC}/keep.txt`, Buffer.from("the reader's own file"));
    io.writeText(MARKER, JSON.stringify({ dataVersion: "../..", installedAt: 1, files: FILES }));

    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    expect((await engine.status()).status).toBe(DownloadStatus.IDLE);
    await engine.start();
    await engine.remove();
    expect(files.has(`${DOC}/keep.txt`)).toBe(true);
  });

  describe("the reader's pause and delete", () => {
    it("hold across a relaunch until the reader starts it again", async () => {
      const { io, calls, behaviour } = makeEngineIo();
      behaviour.holdNextDownload = true;
      const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
      const job = engine.start();
      await new Promise((done) => setTimeout(done, 0));
      engine.pause();
      await job;
      expect(engine.snapshot().held).toBe(true);

      const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
      expect((await relaunched.status()).held).toBe(true);
      await relaunched.start();
      expect(calls.download).toBe(1);

      await relaunched.start({ byReader: true });
      expect(relaunched.snapshot().held).toBe(false);
      expect((await relaunched.status()).status).toBe(DownloadStatus.COMPLETE);
    });

    it("keep the data off after a delete", async () => {
      const { io, calls } = makeEngineIo();
      const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
      await engine.start();
      await engine.remove();
      await engine.start();
      expect(calls.download).toBe(1);
      expect((await engine.status()).held).toBe(true);
    });

    it("differ from a suspend, which resumes by itself", async () => {
      const { io, behaviour } = makeEngineIo();
      behaviour.holdNextDownload = true;
      const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
      const job = engine.start();
      await new Promise((done) => setTimeout(done, 0));
      engine.suspend();
      await job;
      const state = await engine.status();
      expect(state.status).toBe(DownloadStatus.PAUSED);
      expect(state.held).toBe(false);
    });
  });

  describe("a suspend or pause before the download starts", () => {
    // The source lookup is still pending when the app leaves the front.
    const pendingSource = () => {
      let release: () => void = () => undefined;
      const source = sourceFor(engineDataFor("v0.7.0"));
      const gate = new Promise<void>((resolve) => (release = resolve));
      return { release, source: () => gate.then(source) };
    };

    it("holds off the download until the app starts it again", async () => {
      const { io, calls } = makeEngineIo();
      const lookup = pendingSource();
      const engine = createEngineData(io, lookup.source);
      const started = engine.start();
      engine.suspend();
      lookup.release();
      await started;
      expect(calls.resumedFrom).toEqual([]);

      await engine.start();
      expect(calls.resumedFrom).toEqual([null]);
      expect((await engine.status()).status).toBe(DownloadStatus.COMPLETE);
    });

    it("keeps the reader's pause until their tap", async () => {
      const { io, calls } = makeEngineIo();
      const lookup = pendingSource();
      const engine = createEngineData(io, lookup.source);
      const started = engine.start();
      engine.pause();
      lookup.release();
      await started;
      await engine.start();
      expect(calls.resumedFrom).toEqual([]);

      await engine.start({ byReader: true });
      expect(calls.resumedFrom).toEqual([null]);
    });
  });

  it("reports a failed check of the zip on disk as an error", async () => {
    const { io, files } = makeEngineIo();
    files.set(zipOf("v0.7.0"), Buffer.from("engine-pages-v0.7.0.zip"));
    io.digest = () => Promise.reject(new Error("read failed"));
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await expect(engine.start()).resolves.toBeUndefined();
    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
  });

  it("keeps an install whose marker is written when tidying up fails", async () => {
    const { io, files } = makeEngineIo();
    const remove = io.remove;
    io.remove = (uri) => {
      if (uri === zipOf("v0.7.0") && files.has(MARKER)) throw new Error("busy");
      remove(uri);
    };
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
  });

  it("counts the reader's tap on a download the app already started", async () => {
    const { io, behaviour } = makeEngineIo();
    behaviour.holdNextDownload = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    const job = engine.start();
    await new Promise((done) => setTimeout(done, 0));
    void engine.start({ byReader: true });
    expect(engine.snapshot().byReader).toBe(true);
    engine.suspend();
    await job;

    const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    expect((await relaunched.status()).byReader).toBe(true);
  });

  it("remembers that the reader's tap started a download, across a relaunch", async () => {
    const { io, behaviour } = makeEngineIo();
    behaviour.holdNextDownload = true;
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    const job = engine.start({ byReader: true });
    await new Promise((done) => setTimeout(done, 0));
    expect(engine.snapshot().byReader).toBe(true);
    engine.suspend();
    await job;

    const relaunched = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    expect((await relaunched.status()).byReader).toBe(true);
  });
});

describe("EngineData's size on the phone", () => {
  // The size comes from what is installed, so it shows with no network.
  it("reads the installed pages' size from the phone while offline", async () => {
    const { io, files, engine } = updatablePhone();
    await engine.start();
    const marker = JSON.parse(files.get(MARKER)?.toString() ?? "null");
    const total = marker.files.reduce((sum: number, f: { bytes: number }) => sum + f.bytes, 0);

    const offline = createEngineData(io, async () => null);
    expect(offline.snapshot().bytes).toBeNull();
    await offline.status();
    expect(offline.snapshot().bytes).toBe(total);
  });
});

// v0.7.0 published again with each page's letter layer and tajweed entries.
const TAJWEED_ENTRIES: Record<string, Buffer> = {
  ...SAMPLE,
  ...Object.fromEntries(
    ["001", "002", "604"].flatMap((p) => [
      [`${p}.qvl`, Buffer.from(`letters ${p}`)],
      [`${p}.tajweed.json`, Buffer.from("[]")],
    ])
  ),
};
const TAJWEED_ZIP = Buffer.from("engine-pages-v0.7.0-tajweed.zip");
const TAJWEED_RELEASE = engineDataFor("v0.7.0", {
  bytes: TAJWEED_ZIP.length,
  sha256: sha(TAJWEED_ZIP),
  files: filesOf(TAJWEED_ENTRIES),
});
const ENGINE_ROOT = `${DOC}/quran/engine`;

const markerOf = (files: Map<string, Buffer>) => JSON.parse(files.get(MARKER)!.toString());
// Folders beside the versions: a staged release, or the one it replaces.
const asideFolders = (files: Map<string, Buffer>) =>
  [...files.keys()].filter((k) => k.startsWith(`${ENGINE_ROOT}/_`));
const renameKeys = (files: Map<string, Buffer>, from: string, to: string) => {
  for (const key of [...files.keys()].filter((k) => k.startsWith(`${from}/`))) {
    files.set(`${to}${key.slice(from.length)}`, files.get(key)!);
    files.delete(key);
  }
};

// A phone that installed the first v0.7.0, opened again after the release
// with tajweed. Records written before hashes were kept have none.
const republishedPhone = async ({ hashKept = false, release = TAJWEED_RELEASE } = {}) => {
  const first = makeEngineIo();
  await createEngineData(first.io, sourceFor(engineDataFor("v0.7.0"))).start();
  if (!hashKept) {
    const { sha256: _, ...kept } = markerOf(first.files);
    first.files.set(MARKER, Buffer.from(JSON.stringify(kept)));
  }
  return launch(first.files, release);
};
const launch = (disk: Map<string, Buffer>, release = TAJWEED_RELEASE) => {
  const phone = makeEngineIo(disk);
  if (release === TAJWEED_RELEASE) {
    phone.behaviour.zipEntries = TAJWEED_ENTRIES;
    phone.behaviour.zipBytes = TAJWEED_ZIP;
  }
  return { ...phone, engine: createEngineData(phone.io, sourceFor(release)) };
};

describe("EngineData releases of one version", () => {
  it("updates a v0.7.0 install to the release with tajweed", async () => {
    const { engine, files, io, calls } = await republishedPhone();
    expect((await engine.status()).update).toBe(EngineUpdate.WAITING);
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
      update: EngineUpdate.NONE,
    });
    expect(markerOf(files)).toMatchObject({ sha256: sha(TAJWEED_ZIP) });
    expect(markerOf(files).files).toHaveLength(9);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvl`)).toBe(true);
    expect(engine.hasTajweed()).toBe(true);
    expect(asideFolders(files)).toEqual([]);
    await engine.start();
    expect(calls.download).toBe(1);
  });

  it("offers nothing when the installed release is the published one", async () => {
    const { engine, calls } = await republishedPhone({
      hashKept: true,
      release: engineDataFor("v0.7.0"),
    });
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    await engine.start();
    expect(calls.download).toBe(0);
  });

  const RELEASE = engineDataFor("v0.7.0");

  it("keeps the pages of a record without a hash when the release lists the same files", async () => {
    const { engine, files, calls } = await republishedPhone({ release: RELEASE });
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    expect(markerOf(files)).toMatchObject({ sha256: RELEASE.pages.sha256 });
    await engine.start();
    expect(calls).toMatchObject({ download: 0, lists: 1 });
  });

  it("keeps them too when a start comes before any status check", async () => {
    const { engine, files, calls } = await republishedPhone({ release: RELEASE });
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(markerOf(files)).toMatchObject({ sha256: RELEASE.pages.sha256 });
    expect(calls.download).toBe(0);
  });

  it("reads the file list once for two checks at the same time", async () => {
    const { engine, calls } = await republishedPhone({ release: RELEASE });
    await Promise.all([engine.status(), engine.status()]);
    expect(calls.lists).toBe(1);
  });

  // Checks that each read another manifest, as when a release lands between them.
  const checksOf = async (...lists: (typeof RELEASE)[]) => {
    const { files } = await republishedPhone({ release: RELEASE });
    const phone = makeEngineIo(files);
    const answers = [...lists];
    const engine = createEngineData(phone.io, () => sourceFor(answers.shift() ?? lists[0])());
    return { ...phone, engine, checkAll: () => lists.map(() => engine.status()) };
  };
  const OTHER = engineDataFor("v0.7.0", { files: FILES.slice(1), sha256: "c".repeat(64) });
  const CHANGED = engineDataFor("v0.7.0", {
    files: [{ ...FILES[0], sha256: "d".repeat(64) }],
    sha256: "e".repeat(64),
  });
  const listsLeft = (files: Map<string, Buffer>) =>
    [...files.keys()].filter((k) => k.startsWith(`${CACHE}/`) && k.endsWith(".json"));

  it("reads two releases' lists at the same time, each from its own file", async () => {
    const { checkAll, files, calls } = await checksOf(RELEASE, CHANGED);
    await Promise.all(checkAll());
    expect(calls.lists).toBe(2);
    expect(markerOf(files).sha256).toBe(RELEASE.pages.sha256);
    expect(listsLeft(files)).toEqual([]);
  });

  it("reads a list once while another release's is on its way", async () => {
    const { checkAll, calls } = await checksOf(CHANGED, OTHER, CHANGED);
    await Promise.all(checkAll());
    expect(calls.lists).toBe(2);
  });

  it("pauses every list on its way, and leaves no part of one", async () => {
    const { checkAll, engine, files, behaviour, calls } = await checksOf(CHANGED, OTHER);
    behaviour.holdLists = 2;
    const checks = Promise.all(checkAll());
    await waitUntil(() => calls.lists === 2);
    engine.suspend();
    await checks;
    expect(listsLeft(files)).toEqual([]);
  });

  it("leaves no part of a list that breaks off", async () => {
    const { checkAll, files, behaviour } = await checksOf(CHANGED);
    behaviour.dropLists = 1;
    await Promise.all(checkAll());
    expect(listsLeft(files)).toEqual([]);
  });

  // The installed zip carried files the published list leaves out.
  it("keeps installed pages whose record names more files than the release", async () => {
    const first = makeEngineIo();
    const extra = { ...SAMPLE, "ornaments.qvo": Buffer.from("QVO1") };
    first.behaviour.zipEntries = extra;
    await createEngineData(
      first.io,
      sourceFor(engineDataFor("v0.7.0", { files: filesOf(extra) }))
    ).start();
    const { engine, calls } = launch(first.files, RELEASE);
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    await engine.start();
    expect(calls).toMatchObject({ download: 0, lists: 0 });
  });

  it("offers the release when its file list cannot be read", async () => {
    const { engine, behaviour, files } = await republishedPhone({ release: RELEASE });
    behaviour.dropLists = 1;
    expect((await engine.status()).update).toBe(EngineUpdate.WAITING);
    expect(markerOf(files).sha256).toBeUndefined();
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
  });

  it("keeps the installed files when the update fails part way", async () => {
    const { engine, files, io, behaviour } = await republishedPhone();
    await engine.status();
    // The unzip writes one file the installed folder lacks, then stops.
    const { "001.qvl": letters, ...rest } = TAJWEED_ENTRIES;
    behaviour.zipEntries = { "001.qvl": letters, ...rest };
    behaviour.failNextUnzip = true;
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
      update: EngineUpdate.NONE,
    });
    expect(markerOf(files).files).toHaveLength(3);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvl`)).toBe(false);
    expect(asideFolders(files)).toEqual([]);
    expect(engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
  });

  it("keeps a new marker a launch could not move when the release fails", async () => {
    const { files, io, behaviour } = await republishedPhone();
    // The only whole marker is the new one: the move over the old one failed.
    files.set(NEXT_MARKER, files.get(MARKER)!);
    files.delete(MARKER);
    const stuck: EngineIo = {
      ...io,
      move: () => {
        throw new Error("cannot move");
      },
    };
    behaviour.failNextUnzip = true;
    await createEngineData(stuck, sourceFor(TAJWEED_RELEASE)).start();
    expect(files.has(NEXT_MARKER)).toBe(true);

    const next = launch(files);
    expect(await next.engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(next.io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
  });

  it("removes the folders a killed update left beside the versions", async () => {
    const { files } = await republishedPhone({ hashKept: true, release: engineDataFor("v0.7.0") });
    files.set(`${ENGINE_ROOT}/_staging-v0.7.0/001.qvl`, Buffer.from("half"));
    files.set(`${ENGINE_ROOT}/_replaced-v0.6.0/001.qvp`, Buffer.from("old"));
    const next = launch(files, engineDataFor("v0.7.0"));
    await next.engine.status();
    expect(asideFolders(next.files)).toEqual([]);
    expect(next.io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);
  });

  it("starts a paused download over when its record names no release", async () => {
    const { io, files, calls } = makeEngineIo();
    files.set(RESUME, Buffer.from(JSON.stringify({ dataVersion: "v0.7.0", task: "old-token" })));
    files.set(zipOf("v0.7.0"), Buffer.from("part"));
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(calls.resumedFrom).toEqual([null]);
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  // The open pages keep their folder; the next launch moves the release in.
  const stagedDisk = async () => {
    const phone = await republishedPhone();
    await phone.engine.status();
    expect(phone.engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
    await phone.engine.start();
    return phone;
  };

  it("stages the update while pages are open and swaps it at the next launch", async () => {
    const { engine, files, io, calls } = await stagedDisk();
    expect(markerOf(files).files).toHaveLength(3);
    expect(io.exists(`${dirOf("v0.7.0")}/001.qvl`)).toBe(false);
    expect((await engine.status()).update).toBe(EngineUpdate.NONE);
    await engine.start();
    expect(calls.download).toBe(1);

    const next = launch(files);
    expect(await next.engine.status()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      update: EngineUpdate.NONE,
    });
    expect(markerOf(next.files).files).toHaveLength(9);
    expect(next.io.exists(`${dirOf("v0.7.0")}/001.qvl`)).toBe(true);
    expect(next.engine.hasTajweed()).toBe(true);
    expect(asideFolders(next.files)).toEqual([]);
    expect(next.calls.download).toBe(0);
  });

  it.each([
    ["the installed folder moved aside", false],
    ["the release moved in", true],
  ])("finishes a swap a kill cut short after %s", async (_, movedIn) => {
    const { files } = await stagedDisk();
    renameKeys(files, dirOf("v0.7.0"), `${ENGINE_ROOT}/_replaced-v0.7.0`);
    if (movedIn) renameKeys(files, `${ENGINE_ROOT}/_staging-v0.7.0`, dirOf("v0.7.0"));
    const next = launch(files);
    expect((await next.engine.status()).status).toBe(DownloadStatus.COMPLETE);
    expect(markerOf(next.files).files).toHaveLength(9);
    expect(next.io.exists(`${dirOf("v0.7.0")}/001.qvl`)).toBe(true);
    expect(asideFolders(next.files)).toEqual([]);
  });

  it("puts the installed folder back when the swap cannot finish", async () => {
    const { files } = await stagedDisk();
    const next = launch(files);
    next.behaviour.renamesBeforeFailure = 1;
    expect((await next.engine.status()).status).toBe(DownloadStatus.COMPLETE);
    expect(markerOf(next.files).files).toHaveLength(3);
    expect(next.engine.pageUri(1)).toBe(`${dirOf("v0.7.0")}/001.qvp`);
    expect(next.io.exists(`${dirOf("v0.7.0")}/001.qvp`)).toBe(true);

    const again = launch(next.files);
    await again.engine.status();
    expect(markerOf(again.files).files).toHaveLength(9);
  });

  // A launch whose swap stopped after the installed folder moved aside, on a
  // disk where no folder can be renamed.
  const stuckSwap = async (release = TAJWEED_RELEASE) => {
    const { files } = await stagedDisk();
    renameKeys(files, dirOf("v0.7.0"), `${ENGINE_ROOT}/_replaced-v0.7.0`);
    const phone = launch(files, release);
    const io: EngineIo = {
      ...phone.io,
      renameFolder: () => {
        throw new Error("cannot rename");
      },
    };
    return { ...phone, engine: createEngineData(io, sourceFor(release)) };
  };

  it("keeps both folders of a swap that could not finish, for the next launch", async () => {
    const { engine, files } = await stuckSwap();
    await engine.status();
    expect(files.has(`${ENGINE_ROOT}/_replaced-v0.7.0/001.qvp`)).toBe(true);
    expect(files.has(`${ENGINE_ROOT}/_staging-v0.7.0/001.qvl`)).toBe(true);

    const next = launch(files);
    expect((await next.engine.status()).status).toBe(DownloadStatus.COMPLETE);
    expect(markerOf(next.files).files).toHaveLength(9);
    expect(asideFolders(next.files)).toEqual([]);
  });

  it("drops a staged release when the version installs again into its folder", async () => {
    const published = engineDataFor("v0.7.0");
    const { engine, files } = await stuckSwap(published);
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(files.has(STAGED)).toBe(false);

    const next = launch(files, published);
    await next.engine.status();
    expect(markerOf(next.files)).toMatchObject({ sha256: published.pages.sha256 });
    expect(markerOf(next.files).files).toHaveLength(3);
    expect(asideFolders(next.files)).toEqual([]);
  });

  it("drops a staged release when a newer one of the version fails to stage", async () => {
    const first = await republishedPhone();
    let release = TAJWEED_RELEASE;
    const phone = makeEngineIo(first.files);
    phone.behaviour.zipEntries = TAJWEED_ENTRIES;
    phone.behaviour.zipBytes = TAJWEED_ZIP;
    const engine = createEngineData(phone.io, () => sourceFor(release)());
    await engine.status();
    engine.pageUri(1);
    await engine.start();
    expect(phone.files.has(STAGED)).toBe(true);

    const THIRD_ZIP = Buffer.from("engine-pages-v0.7.0-third.zip");
    release = engineDataFor("v0.7.0", {
      bytes: THIRD_ZIP.length,
      sha256: sha(THIRD_ZIP),
      files: filesOf(TAJWEED_ENTRIES),
    });
    phone.behaviour.zipBytes = THIRD_ZIP;
    phone.behaviour.failNextUnzip = true;
    await engine.start();
    expect(phone.files.has(STAGED)).toBe(false);
    expect(asideFolders(phone.files)).toEqual([]);

    const next = launch(phone.files);
    await next.engine.status();
    expect(markerOf(next.files).files).toHaveLength(3);
  });
});

describe("EngineData's file list", () => {
  it("fails a first install before the zip when the list breaks off, and retries", async () => {
    const { io, behaviour, calls } = makeEngineIo();
    behaviour.dropLists = 1;
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
    expect(calls.download).toBe(0);
    await engine.start({ byReader: true });
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  it.each([
    ["another hash", { sha256: "b".repeat(64) }],
    ["another size", { bytes: 1 }],
  ])("refuses a list with %s", async (_, wrong) => {
    const { io, calls } = makeEngineIo();
    const data = engineDataFor("v0.7.0");
    data.pages.fileList = { ...data.pages.fileList, ...wrong };
    const engine = createEngineData(io, sourceFor(data));
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
    expect(calls.download).toBe(0);
  });

  it("ignores a file in the zip that the list does not name", async () => {
    const { io, files, behaviour } = makeEngineIo();
    behaviour.zipEntries = { ...SAMPLE, "extra.json": Buffer.from("{}") };
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(markerOf(files).files).toEqual(FILES);
  });
});

describe("EngineData's ornaments", () => {
  const ORNAMENTS = ornamentsFor("v0.9.0");
  const PUBLISHED = engineDataFor("v0.7.0", {}, ORNAMENTS);
  const phoneWithPages = async () => {
    const phone = makeEngineIo();
    const engine = createEngineData(phone.io, sourceFor(PUBLISHED));
    await engine.start();
    return { ...phone, engine };
  };

  it("never hands out an ornament file from the pages' zip", async () => {
    const { io, behaviour } = makeEngineIo();
    behaviour.zipEntries = { ...SAMPLE, "ornaments.qvo": Buffer.from("QVO1") };
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.0")));
    await engine.start();
    expect(io.exists(`${dirOf("v0.7.0")}/ornaments.qvo`)).toBe(true);
    expect(engine.ornamentsUri()).toBe("");
    await engine.fetchOrnaments();
    expect(engine.ornamentsUri()).toBe("");
  });

  it("downloads them once the pages are whole, tells its listeners and counts their size", async () => {
    const { engine, calls } = await phoneWithPages();
    const pages = engine.snapshot().bytes ?? 0;
    const listener = jest.fn();
    engine.subscribe(listener);
    await engine.fetchOrnaments();
    expect(engine.ornamentsUri()).not.toBe("");
    expect(listener).toHaveBeenCalled();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      bytes: pages + ORNAMENTS.bytes,
    });
    expect(calls).toMatchObject({ download: 1, ornaments: 1 });
  });

  it("waits for the pages, and while the reader holds the data", async () => {
    const { io, calls } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(PUBLISHED));
    await engine.fetchOrnaments();
    expect(calls.ornaments).toBe(0);
    await engine.start();
    engine.pause();
    await engine.fetchOrnaments();
    expect(calls.ornaments).toBe(0);
  });

  it("keeps the pages whole when they fail to arrive", async () => {
    const { engine, behaviour } = await phoneWithPages();
    behaviour.dropOrnaments = 1;
    await engine.fetchOrnaments();
    expect(engine.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
    });
    expect(engine.ornamentsUri()).toBe("");
  });

  it("keeps them when an update replaces the pages", async () => {
    const { engine, files } = await phoneWithPages();
    await engine.fetchOrnaments();
    const uri = engine.ornamentsUri();
    const next = makeEngineIo(files);
    const updated = createEngineData(next.io, sourceFor(engineDataFor("v0.8.0", {}, ORNAMENTS)));
    await updated.start();
    expect(updated.snapshot().dataVersion).toBe("v0.8.0");
    expect(updated.ornamentsUri()).toBe(uri);
    expect(next.io.exists(uri)).toBe(true);
  });

  it("go with the pages when the reader deletes them, even part way", async () => {
    const { engine, behaviour, files, calls } = await phoneWithPages();
    behaviour.holdNextOrnaments = true;
    const fetching = engine.fetchOrnaments();
    await waitUntil(() => calls.ornaments === 1);
    await engine.remove();
    await fetching;
    expect(engine.ornamentsUri()).toBe("");
    expect([...files.keys()].filter((k) => k.includes("ornaments"))).toEqual([]);
    await engine.fetchOrnaments();
    expect(calls.ornaments).toBe(1);
  });
});

describe("EngineData logging", () => {
  beforeEach(() => {
    jest
      .mocked(AppLogger.event)
      .mockReset()
      .mockImplementation(() => {
        throw new Error("log unavailable");
      });
  });

  afterEach(() => jest.mocked(AppLogger.event).mockReset());

  it.each([
    QuranDownloadStep.SOURCE,
    QuranDownloadStep.DOWNLOAD,
    QuranDownloadStep.UNZIP,
    QuranDownloadStep.VERIFY,
    QuranDownloadStep.MARK,
  ])("logs failure at %s and keeps the engine in its normal error state", async (step) => {
    const version = "V0.7.2";
    const data = engineDataFor(version);
    const { io, behaviour } = makeEngineIo();
    const failure = new Error("server returned HTTP 503");
    const source =
      step === QuranDownloadStep.SOURCE
        ? async () => {
            throw failure;
          }
        : sourceFor(data);
    if (step === QuranDownloadStep.DOWNLOAD) {
      jest
        .spyOn(io, "download")
        .mockReturnValue({ done: Promise.reject(failure), pause: jest.fn() });
    }
    if (step === QuranDownloadStep.UNZIP) behaviour.failNextUnzip = true;
    if (step === QuranDownloadStep.VERIFY) behaviour.zipBytes = Buffer.from("corrupt");
    if (step === QuranDownloadStep.MARK) {
      jest.spyOn(io, "writeText").mockImplementation(() => {
        throw failure;
      });
    }

    const engine = createEngineData(io, source);
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_FAILED,
      expect.objectContaining({
        kind: QuranDownloadKind.ENGINE,
        step,
        minor: step === QuranDownloadStep.SOURCE ? 0 : 7,
        patch: step === QuranDownloadStep.SOURCE ? 0 : 2,
        expected_bytes: step === QuranDownloadStep.SOURCE ? 0 : data.pages.bytes,
        status: [QuranDownloadStep.SOURCE, QuranDownloadStep.DOWNLOAD, QuranDownloadStep.MARK].some(
          (value) => value === step
        )
          ? 503
          : 0,
      }),
      expect.anything()
    );
  });

  it("records bytes on failure when the partial archive is outside the destination", async () => {
    const data = engineDataFor("v0.7.2");
    const { io } = makeEngineIo();
    const transferred = 5;
    const download = io.download;
    jest.spyOn(io, "download").mockImplementation((asked) => {
      if (asked.url.endsWith(data.pages.fileList.url)) return download(asked);
      asked.onProgress(null, transferred);
      return { done: Promise.reject(new Error("network lost")), pause: jest.fn() };
    });
    const engine = createEngineData(io, sourceFor(data));

    await engine.start();

    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_FAILED,
      expect.objectContaining({ step: QuranDownloadStep.DOWNLOAD, bytes: transferred }),
      expect.anything()
    );
  });

  it("reports a failed pause-state write without hiding the install error", async () => {
    const { io, behaviour } = makeEngineIo();
    behaviour.pauseNextDownload = true;
    jest.spyOn(io, "writeText").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    const engine = createEngineData(io, sourceFor(engineDataFor("v0.7.2")));
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.ERROR);
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_FAILED,
      expect.objectContaining({ step: QuranDownloadStep.WRITE_RESUME, minor: 7, patch: 2 }),
      expect.anything()
    );
  });

  it("records a paused transfer and its resumed install even if logging throws", async () => {
    const data = engineDataFor("v0.7.2");
    const { io, behaviour, calls } = makeEngineIo();
    const engine = createEngineData(io, sourceFor(data));
    behaviour.pauseNextDownload = true;
    await engine.start();
    expect(engine.snapshot().status).toBe(DownloadStatus.PAUSED);
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_PAUSED,
      expect.objectContaining({
        step: QuranDownloadStep.DOWNLOAD,
        bytes: 5,
        expected_bytes: data.pages.bytes,
      })
    );
    await engine.start();
    expect(calls.resumedFrom).toEqual([null, "resume-token"]);
    expect(engine.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_RESUMED,
      expect.objectContaining({
        step: QuranDownloadStep.DOWNLOAD,
        expected_bytes: data.pages.bytes,
      })
    );
  });
});
