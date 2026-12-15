import { DatabaseSync } from "node:sqlite";

import { mutashabihatKeysOf } from "@/services/mutashabihatKeys";

// The content DB's table on Node's SQLite, behind expo-sqlite's read call.
const contentDb = () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE mutashabihat_members (
    group_id INTEGER NOT NULL, surah INTEGER NOT NULL, ayah INTEGER NOT NULL,
    highlight_spans TEXT
  )`);
  const add = db.prepare("INSERT INTO mutashabihat_members VALUES (?, ?, ?, NULL)");
  add.run(1, 2, 5);
  add.run(2, 2, 5);
  add.run(1, 3, 7);
  add.run(3, 112, 1);
  for (let ayah = 1; ayah <= 1200; ayah += 100) add.run(9, 26, ayah);
  const statements: string[] = [];
  const handle = {
    getAllAsync: async (sql: string, params: number[]) => {
      statements.push(sql);
      return db.prepare(sql).all(...params);
    },
  };
  return {
    handle,
    statements,
    count: () => db.prepare("SELECT COUNT(*) AS n FROM mutashabihat_members").get(),
  };
};

describe("mutashabihatKeysOf", () => {
  it("keys the given ayahs that belong to a group, once each", async () => {
    const { handle } = contentDb();
    const keys = await mutashabihatKeysOf(handle, [
      { surah: 2, ayah: 4 },
      { surah: 2, ayah: 5 },
      { surah: 3, ayah: 7 },
      { surah: 3, ayah: 8 },
    ]);
    expect([...keys].sort()).toEqual(["2:5", "3:7"]);
  });

  it("asks nothing for no ayahs", async () => {
    const { handle, statements } = contentDb();
    expect((await mutashabihatKeysOf(handle, [])).size).toBe(0);
    expect(statements).toEqual([]);
  });

  it("splits a long ayah list under SQLite's variable limit", async () => {
    const { handle, statements } = contentDb();
    const ayahs = Array.from({ length: 1200 }, (_, i) => ({ surah: 26, ayah: i + 1 }));
    const keys = await mutashabihatKeysOf(handle, ayahs);
    expect(keys.size).toBe(12);
    expect(statements.length).toBe(3);
  });

  it("only reads the table", async () => {
    const { handle, statements, count } = contentDb();
    const before = count();
    await mutashabihatKeysOf(handle, [{ surah: 112, ayah: 1 }]);
    expect(statements.every((s) => /^\s*SELECT\b/i.test(s))).toBe(true);
    expect(count()).toEqual(before);
  });
});
