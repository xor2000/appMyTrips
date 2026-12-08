import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backup } from '../src/node/backup';
import { importDump } from '../src/node/import';
import { migrate } from '../src/node/migrate';
import { asD1, openDatabase } from '../src/node/sqlite';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'mytrips-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('adaptateur D1 sur SQLite', () => {
  it('annule tout le lot si une requête échoue', async () => {
    const d1 = asD1(openDatabase(':memory:'));
    await d1.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
    const insert = d1.prepare('INSERT INTO t (id) VALUES (?)');
    await expect(d1.batch([insert.bind(1), insert.bind(1)])).rejects.toThrow();
    expect(await d1.prepare('SELECT count(*) AS n FROM t').first('n')).toBe(0);
    await d1.batch([insert.bind(2)]);
    expect(await d1.prepare('SELECT count(*) AS n FROM t').first('n')).toBe(1);
  });

  it('compte les lignes modifiées, avec ou sans RETURNING', async () => {
    const d1 = asD1(openDatabase(':memory:'));
    await d1.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, ok INTEGER)');
    const insert = await d1.prepare('INSERT INTO t (ok) VALUES (?) RETURNING id').bind(true).run();
    expect(insert).toMatchObject({ results: [{ id: 1 }], meta: { changes: 1 } });
    expect((await d1.prepare('SELECT * FROM t').all()).meta.changes).toBe(0);
    expect((await d1.prepare('UPDATE t SET ok = 0 WHERE id = 9').run()).meta.changes).toBe(0);
  });

  it('applique les clés étrangères', async () => {
    const d1 = asD1(openDatabase(':memory:'));
    await d1.exec(
      'CREATE TABLE p (id TEXT PRIMARY KEY); CREATE TABLE e (p TEXT REFERENCES p (id))',
    );
    await expect(d1.prepare("INSERT INTO e VALUES ('x')").run()).rejects.toThrow(/FOREIGN KEY/);
  });
});

describe('migrations, import et sauvegarde', () => {
  const migrations = path.join(import.meta.dirname, '../migrations');

  it("n'applique chaque migration qu'une fois", () => {
    const db = openDatabase(':memory:');
    expect(migrate(db, migrations)).toEqual(readdirSync(migrations).sort());
    expect(migrate(db, migrations)).toEqual([]);
  });

  it('importe un export D1, images comprises, sans écraser une base', () => {
    const dump = path.join(dir, 'export.sql');
    writeFileSync(
      dump,
      "PRAGMA defer_foreign_keys=TRUE;\nCREATE TABLE e (p TEXT REFERENCES p (id), b BLOB);\nINSERT INTO e VALUES('a',X'00ff');\nCREATE TABLE p (id TEXT PRIMARY KEY);\nINSERT INTO p VALUES('a');\n",
    );
    const file = path.join(dir, 'base.db');
    expect(importDump(dump, file)).toEqual({ e: 1, p: 1 });
    const db = openDatabase(file);
    expect(db.prepare('SELECT b FROM e').get()?.b).toEqual(new Uint8Array([0, 255]));
    db.close();
    expect(() => importDump(dump, file)).toThrow(/existe déjà/);
  });

  it('sauvegarde la base ouverte et ne garde que les plus récentes', () => {
    const file = path.join(dir, 'base.db');
    const db = openDatabase(file);
    migrate(db, migrations);
    const out = path.join(dir, 'backups');
    for (const day of ['01', '02', '03']) backup(file, out, new Date(`2026-12-${day}`), 2);
    backup(file, out, new Date('2026-12-03'), 2);
    expect(readdirSync(out).sort()).toEqual(['mytrips-2026-12-02.db', 'mytrips-2026-12-03.db']);
    db.close();
  });
});
