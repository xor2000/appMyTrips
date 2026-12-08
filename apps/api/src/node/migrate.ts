import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from './sqlite';

/**
 * Applique les migrations manquantes, dans l'ordre, et renvoie leurs noms. La table de suivi est
 * celle de Wrangler (`d1_migrations`) : une base importée de D1 garde son historique.
 */
export function migrate(db: DatabaseSync, directory: string): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`);
  const done = new Set(
    db
      .prepare('SELECT name FROM d1_migrations')
      .all()
      .map((row) => row.name),
  );
  const pending = readdirSync(directory)
    .filter((name) => name.endsWith('.sql') && !done.has(name))
    .sort();
  for (const name of pending) {
    const sql = readFileSync(path.join(directory, name), 'utf8');
    transaction(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name);
    });
  }
  return pending;
}
