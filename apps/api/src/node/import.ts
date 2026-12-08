import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/**
 * Crée la base `file` à partir d'un export `wrangler d1 export`. Refuse d'écraser une base
 * existante. Renvoie le nombre de lignes par table, à comparer avec D1.
 */
export function importDump(dump: string, file: string): Record<string, number> {
  if (existsSync(file)) throw new Error(`La base existe déjà : ${file}`);
  // Clés étrangères vérifiées à la fin : l'export n'ordonne pas les tables selon leurs liens.
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: false });
  try {
    db.exec('BEGIN');
    db.exec(readFileSync(dump, 'utf8'));
    db.exec('COMMIT');
    const broken = db.prepare('PRAGMA foreign_key_check').all();
    if (broken.length > 0) throw new Error(`Liens cassés : ${JSON.stringify(broken.slice(0, 5))}`);
    const check = db.prepare('PRAGMA integrity_check').get()?.integrity_check;
    if (check !== 'ok') throw new Error(`Base corrompue : ${String(check)}`);
    return countRows(db);
  } finally {
    db.close();
  }
}

export function countRows(db: DatabaseSync): Record<string, number> {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`,
    )
    .all()
    .map((row) => String(row.name));
  return Object.fromEntries(
    tables.map((name) => [
      name,
      Number(db.prepare(`SELECT count(*) AS n FROM "${name}"`).get()?.n),
    ]),
  );
}
