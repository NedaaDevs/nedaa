import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { createEngineData } from "@/services/quran-engine/engineData";
import { getShownMushaf } from "@/services/quran-engine/shownMushaf";
import {
  FILES,
  MARKER,
  MARKER_1405,
  ORNAMENTS_DIR,
  SAMPLE,
  SAMPLE_1405,
  dir1405Of,
  dirOf,
  engineDataFor,
  makeEngineIo,
  ornamentsFor,
  pages1405For,
  sourceFor,
} from "@/test-helpers/engineIoMemory";

jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: jest.fn(),
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
// Both prints carry one version, as the published data does.
const VERSION = "v1.1.0";

const choiceOf = (start: EngineMushaf) => {
  let chosen = start;
  const listeners = new Set<() => void>();
  return {
    get: () => chosen,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    choose: (next: EngineMushaf) => {
      chosen = next;
      listeners.forEach((l) => l());
    },
  };
};

// One phone whose source publishes both prints; another launch takes its disk.
const phoneWithBoth = (
  start: EngineMushaf = MADINAH_1441,
  disk?: Map<string, Buffer>,
  offers1405 = true
) => {
  const made = makeEngineIo(disk);
  const choice = choiceOf(start);
  const data = engineDataFor(
    VERSION,
    {},
    ornamentsFor("v0.9.0"),
    offers1405 ? pages1405For(VERSION) : null
  );
  const engine = createEngineData(made.io, sourceFor(data), choice);
  const filesUnder = (dir: string) => [...made.files.keys()].filter((k) => k.startsWith(`${dir}/`));
  return { ...made, choice, engine, filesUnder };
};

const withBothInstalled = async () => {
  const phone = phoneWithBoth();
  await phone.engine.start();
  phone.choice.choose(MADINAH_1405);
  await phone.engine.start();
  return phone;
};

describe("two mushafs on one phone", () => {
  it("keeps each print in its own folder with its own record", async () => {
    const { files, filesUnder } = await withBothInstalled();
    expect(filesUnder(dirOf(VERSION))).toHaveLength(FILES.length);
    expect(filesUnder(dir1405Of(VERSION))).toHaveLength(FILES.length);
    for (const name of Object.keys(SAMPLE)) {
      expect(files.get(`${dirOf(VERSION)}/${name}`)).toEqual(SAMPLE[name]);
      expect(files.get(`${dir1405Of(VERSION)}/${name}`)).toEqual(SAMPLE_1405[name]);
    }
    expect(files.has(MARKER)).toBe(true);
    expect(files.has(MARKER_1405)).toBe(true);
  });

  it("downloads only the chosen print", async () => {
    const { engine, calls, filesUnder } = phoneWithBoth(MADINAH_1405);
    await engine.start();
    expect(calls.download).toBe(1);
    expect(filesUnder(dirOf(VERSION))).toHaveLength(0);
    expect(engine.pageUri(1)).toBe(`${dir1405Of(VERSION)}/001.qvp`);
  });

  it("stops a running download when the reader chooses the other print", async () => {
    const { engine, choice, behaviour, calls } = phoneWithBoth();
    behaviour.holdNextDownload = true;
    const running = engine.start();
    for (let turn = 0; turn < 50 && calls.download === 0; turn += 1) await Promise.resolve();
    expect(engine.of(MADINAH_1441).snapshot().status).toBe(DownloadStatus.DOWNLOADING);
    choice.choose(MADINAH_1405);
    await running;
    await engine.start();
    expect(engine.of(MADINAH_1441).snapshot().status).toBe(DownloadStatus.PAUSED);
    expect(engine.of(MADINAH_1405).snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  it("reads the installed print until the chosen one is whole, then changes by itself", async () => {
    const { engine, choice, behaviour } = phoneWithBoth();
    await engine.start();
    behaviour.pauseNextDownload = true;
    choice.choose(MADINAH_1405);
    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      mushaf: MADINAH_1441,
      status: DownloadStatus.COMPLETE,
    });
    expect(engine.chosenSnapshot()).toMatchObject({
      mushaf: MADINAH_1405,
      status: DownloadStatus.PAUSED,
    });
    expect(engine.pageUri(1)).toBe(`${dirOf(VERSION)}/001.qvp`);

    await engine.start();
    expect(engine.snapshot()).toMatchObject({
      mushaf: MADINAH_1405,
      status: DownloadStatus.COMPLETE,
    });
    expect(engine.pageUri(1)).toBe(`${dir1405Of(VERSION)}/001.qvp`);
  });

  it("changes every file it reads, and says so, when the reader chooses the other print", async () => {
    const { engine, choice } = await withBothInstalled();
    const heard = jest.fn();
    const stop = engine.subscribe(heard);
    const inFolder = (dir: string) => {
      expect(engine.pageUri(2)).toBe(`${dir}/002.qvp`);
      expect(engine.atlasJsonUri().startsWith(`${dir}/`)).toBe(true);
    };
    inFolder(dir1405Of(VERSION));
    choice.choose(MADINAH_1441);
    expect(heard).toHaveBeenCalled();
    inFolder(dirOf(VERSION));
    expect(engine.snapshot().mushaf).toBe(MADINAH_1441);
    expect(getShownMushaf()).toBe(MADINAH_1441);
    stop();
    heard.mockClear();
    choice.choose(MADINAH_1405);
    expect(heard).not.toHaveBeenCalled();
    expect(getShownMushaf()).toBe(MADINAH_1405);
  });

  it.each([
    [MADINAH_1405, MADINAH_1441, dir1405Of(VERSION), dirOf(VERSION)],
    [MADINAH_1441, MADINAH_1405, dirOf(VERSION), dir1405Of(VERSION)],
  ])("deletes %s alone and reads %s", async (gone, kept, goneDir, keptDir) => {
    const { engine, filesUnder } = await withBothInstalled();
    await engine.fetchOrnaments();
    await engine.remove(gone);
    expect(filesUnder(goneDir)).toHaveLength(0);
    expect(filesUnder(keptDir)).toHaveLength(FILES.length);
    expect(filesUnder(ORNAMENTS_DIR)).toHaveLength(1);
    expect(engine.snapshot()).toMatchObject({ mushaf: kept, status: DownloadStatus.COMPLETE });
    expect(engine.of(gone).snapshot()).toMatchObject({ status: DownloadStatus.IDLE, held: true });
    expect(engine.of(kept).snapshot().held).toBe(false);
  });

  it("deletes the ornaments with the last print", async () => {
    const { engine, filesUnder } = await withBothInstalled();
    await engine.fetchOrnaments();
    await engine.remove(MADINAH_1441);
    await engine.remove(MADINAH_1405);
    expect(filesUnder(ORNAMENTS_DIR)).toHaveLength(0);
  });

  it("finds both prints at the next launch and deletes neither", async () => {
    const { files } = await withBothInstalled();
    const next = phoneWithBoth(MADINAH_1405, files);
    expect(await next.engine.status()).toMatchObject({
      mushaf: MADINAH_1405,
      status: DownloadStatus.COMPLETE,
    });
    expect(next.engine.of(MADINAH_1441).snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(next.calls.download).toBe(0);
    expect(next.filesUnder(dirOf(VERSION))).toHaveLength(FILES.length);
    expect(next.filesUnder(dir1405Of(VERSION))).toHaveLength(FILES.length);
  });

  it("never shows the other print first at a launch", async () => {
    const { files } = await withBothInstalled();
    const { engine } = phoneWithBoth(MADINAH_1405, files);
    const shown = new Set<EngineMushaf>();
    engine.subscribe(() => {
      const { mushaf, status } = engine.snapshot();
      if (status === DownloadStatus.COMPLETE) shown.add(mushaf);
    });
    await engine.status();
    expect([...shown]).toEqual([MADINAH_1405]);
  });

  it("pauses only the chosen print, and a suspend stops both", async () => {
    const { engine, choice, behaviour, calls } = phoneWithBoth();
    behaviour.holdNextDownload = true;
    const first = engine.start();
    for (let turn = 0; turn < 50 && calls.download === 0; turn += 1) await Promise.resolve();
    expect(engine.of(MADINAH_1441).snapshot().status).toBe(DownloadStatus.DOWNLOADING);
    choice.choose(MADINAH_1405);
    engine.pause();
    expect(engine.of(MADINAH_1441).snapshot().held).toBe(false);
    expect(engine.of(MADINAH_1405).snapshot().held).toBe(true);
    engine.suspend();
    await first;
    expect(engine.of(MADINAH_1441).snapshot().status).not.toBe(DownloadStatus.DOWNLOADING);
  });

  it("stays on the installed print when the source publishes no 1405", async () => {
    const { engine, choice } = phoneWithBoth(MADINAH_1441, undefined, false);
    await engine.start();
    choice.choose(MADINAH_1405);
    await engine.start({ byReader: true });
    expect(engine.snapshot()).toMatchObject({
      mushaf: MADINAH_1441,
      status: DownloadStatus.COMPLETE,
    });
    expect(engine.chosenSnapshot().status).toBe(DownloadStatus.IDLE);
  });
});
