import { createEngineOrnaments } from "@/services/quran-engine/engineOrnaments";
import {
  ORNAMENTS_DIR,
  ORNAMENTS_MARKER,
  engineDataFor,
  makeEngineIo,
  ornamentsFor,
  sourceFor,
} from "@/test-helpers/engineIoMemory";

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: jest.fn(),
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

const publishing = (version: string) =>
  sourceFor(engineDataFor("v0.8.0", {}, ornamentsFor(version)));

const installed = async (version = "v0.9.0") => {
  const phone = makeEngineIo();
  await createEngineOrnaments(phone.io, publishing(version)).fetch();
  return phone;
};
const filesUnder = (files: Map<string, Buffer>) =>
  [...files.keys()].filter((k) => k.startsWith(`${ORNAMENTS_DIR}/`));

describe("createEngineOrnaments", () => {
  it("offers the file and its size once it is whole", async () => {
    const { io, files } = makeEngineIo();
    const ornaments = createEngineOrnaments(io, publishing("v0.9.0"));
    expect(ornaments.uri()).toBe("");
    expect(ornaments.bytes()).toBe(0);

    expect(await ornaments.fetch()).toBe(true);
    expect(files.get(ornaments.uri())?.toString()).toContain("v0.9.0");
    expect(ornaments.bytes()).toBe(ornamentsFor("v0.9.0").bytes);
  });

  it("is found on the next launch, and not downloaded again", async () => {
    const { files } = await installed();
    const next = makeEngineIo(files);
    const ornaments = createEngineOrnaments(next.io, publishing("v0.9.0"));
    expect(ornaments.uri()).not.toBe("");
    expect(await ornaments.fetch()).toBe(false);
    expect(next.calls.ornaments).toBe(0);
  });

  it.each([
    ["breaks off", "dropOrnaments"],
    ["arrives damaged", "damageOrnaments"],
  ] as const)("offers nothing when the download %s, and a later one lands", async (_, fault) => {
    const { io, behaviour, files } = makeEngineIo();
    const ornaments = createEngineOrnaments(io, publishing("v0.9.0"));
    behaviour[fault] = 1;
    expect(await ornaments.fetch()).toBe(false);
    expect(ornaments.uri()).toBe("");
    expect(files.has(ORNAMENTS_MARKER)).toBe(false);
    expect(await ornaments.fetch()).toBe(true);
  });

  it("stops after three failures until the next launch", async () => {
    const { io, behaviour, calls, files } = makeEngineIo();
    const ornaments = createEngineOrnaments(io, publishing("v0.9.0"));
    behaviour.dropOrnaments = 3;
    for (let i = 0; i < 5; i += 1) await ornaments.fetch();
    expect(calls.ornaments).toBe(3);
    expect(await createEngineOrnaments(makeEngineIo(files).io, publishing("v0.9.0")).fetch()).toBe(
      true
    );
  });

  it("starts again after a kill before its record was written", async () => {
    const { files } = await installed();
    files.delete(ORNAMENTS_MARKER);
    const next = createEngineOrnaments(makeEngineIo(files).io, publishing("v0.9.0"));
    expect(next.uri()).toBe("");
    expect(await next.fetch()).toBe(true);
  });

  it.each([
    ["the file is gone", (files: Map<string, Buffer>) => files.delete(filesUnder(files)[0])],
    [
      "the file is cut short",
      (files: Map<string, Buffer>) => files.set(filesUnder(files)[0], Buffer.from("x")),
    ],
    [
      "the record is not JSON",
      (files: Map<string, Buffer>) => files.set(ORNAMENTS_MARKER, Buffer.from("{")),
    ],
    [
      "the record names another format",
      (files: Map<string, Buffer>) => {
        const record = JSON.parse(files.get(ORNAMENTS_MARKER)!.toString());
        files.set(ORNAMENTS_MARKER, Buffer.from(JSON.stringify({ ...record, format: "qvo1" })));
      },
    ],
  ])("offers nothing when %s, and fetches it again", async (_, spoil) => {
    const { files } = await installed();
    spoil(files);
    const next = createEngineOrnaments(makeEngineIo(files).io, publishing("v0.9.0"));
    expect(next.uri()).toBe("");
    expect(await next.fetch()).toBe(true);
    expect(next.uri()).not.toBe("");
  });

  it("replaces an older file under another name, and leaves one on the phone", async () => {
    const { files } = await installed();
    const phone = makeEngineIo(files);
    const ornaments = createEngineOrnaments(phone.io, publishing("v0.9.1"));
    const old = ornaments.uri();
    expect(await ornaments.fetch()).toBe(true);
    expect(ornaments.uri()).not.toBe(old);
    expect(filesUnder(phone.files)).toEqual([ornaments.uri()]);
  });

  it("clears a file no record names before it fetches another", async () => {
    const { files } = await installed();
    files.delete(ORNAMENTS_MARKER);
    const phone = makeEngineIo(files);
    const ornaments = createEngineOrnaments(phone.io, publishing("v0.9.1"));
    expect(await ornaments.fetch()).toBe(true);
    expect(filesUnder(phone.files)).toEqual([ornaments.uri()]);
  });

  // A run killed after the new record was written, before the older file went.
  it("clears an older file beside the published one, and downloads nothing", async () => {
    const { files } = await installed();
    const [older, bytes] = filesUnder(files).map((uri) => [uri, files.get(uri)!] as const)[0];
    const updated = makeEngineIo(files);
    await createEngineOrnaments(updated.io, publishing("v0.9.1")).fetch();
    updated.files.set(older, bytes);

    const phone = makeEngineIo(updated.files);
    const ornaments = createEngineOrnaments(phone.io, publishing("v0.9.1"));
    expect(await ornaments.fetch()).toBe(false);
    expect(filesUnder(phone.files)).toEqual([ornaments.uri()]);
    expect(phone.calls.ornaments).toBe(0);
  });

  it("still fetches a newer file while an old one cannot be removed", async () => {
    const { files } = await installed();
    const stray = `${ORNAMENTS_DIR}/stray.qvo`;
    files.set(stray, Buffer.from("x"));
    const phone = makeEngineIo(files);
    phone.behaviour.failRemoving = [stray];
    const ornaments = createEngineOrnaments(phone.io, publishing("v0.9.1"));
    expect(await ornaments.fetch()).toBe(true);
    expect(filesUnder(phone.files).sort()).toEqual([ornaments.uri(), stray].sort());
  });

  it("keeps the older file when a newer one fails", async () => {
    const { files } = await installed();
    const phone = makeEngineIo(files);
    const ornaments = createEngineOrnaments(phone.io, publishing("v0.9.1"));
    const old = ornaments.uri();
    phone.behaviour.damageOrnaments = 1;
    await ornaments.fetch();
    expect(ornaments.uri()).toBe(old);
    expect(filesUnder(phone.files)).toEqual([old]);
  });

  it.each([
    ["no ornaments", sourceFor(engineDataFor("v0.8.0"))],
    ["nothing at all", sourceFor(null)],
  ])("does nothing while the source publishes %s", async (_, source) => {
    const { io, calls, files } = makeEngineIo();
    expect(await createEngineOrnaments(io, source).fetch()).toBe(false);
    expect(calls.ornaments).toBe(0);
    expect(files.size).toBe(0);
  });

  it("downloads once for two callers", async () => {
    const { io, calls } = makeEngineIo();
    const ornaments = createEngineOrnaments(io, publishing("v0.9.0"));
    await Promise.all([ornaments.fetch(), ornaments.fetch()]);
    expect(calls.ornaments).toBe(1);
  });

  it("removes the file and its record", async () => {
    const { io, files } = makeEngineIo();
    const ornaments = createEngineOrnaments(io, publishing("v0.9.0"));
    await ornaments.fetch();
    await ornaments.remove();
    expect(ornaments.uri()).toBe("");
    expect(files.size).toBe(0);
  });
});
