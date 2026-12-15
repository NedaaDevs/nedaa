import { DownloadStatus } from "@/enums/quran";
import { createEngineData } from "@/services/quran-engine/engineData";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";
import {
  CACHE,
  DOC,
  FILES,
  MARKER,
  SAMPLE,
  dirOf,
  engineDataFor,
  makeEngineIo,
  sha,
  sourceFor,
  zipOf,
} from "@/test-helpers/engineIoMemory";

jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// One phone whose source publishes a version the test can move.
const updatablePhone = () => {
  const made = makeEngineIo();
  let published = "v0.6.0";
  const engine = createEngineData(made.io, () => sourceFor(engineDataFor(published))());
  const publish = (version: string) => {
    published = version;
  };
  const markerVersion = () => JSON.parse(made.files.get(MARKER)!.toString()).dataVersion;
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
    const { engine, publish, behaviour, io, markerVersion } = updatablePhone();
    await engine.start();
    publish("v0.7.0");
    await engine.status();

    behaviour.holdNextDownload = true;
    const running = engine.start();
    await Promise.resolve();
    await Promise.resolve();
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
    expect(engine.wordsUri(2)).toBe(`${dirOf("v0.7.0")}/002.words.json`);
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
    files.set(`${dirOf("v0.6.5")}/001.qvp`, Buffer.from("half"));
    behaviour.failNextList = true;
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
      behaviour.failNextList = true;
      const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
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
      behaviour.failNextList = true;
      const engine = createEngineData(io, sourceFor(engineDataFor("V0.7.0")));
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
      const data = engineDataFor("v0.8.0");
      const files = Object.entries(extra).map(([name, bytes]) => ({
        name,
        bytes: bytes.length,
        sha256: sha(bytes),
      }));
      data.pages.files = [...FILES, ...files];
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
