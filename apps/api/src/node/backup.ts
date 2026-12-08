import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const NAME = /^mytrips-\d{4}-\d{2}-\d{2}\.db$/;

/**
 * Copie cohérente de la base en service (VACUUM INTO), une par jour, et suppression des plus
 * anciennes au-delà de `keep`. Renvoie le chemin de la copie.
 */
export function backup(file: string, directory: string, now: Date, keep = 14): string {
  mkdirSync(directory, { recursive: true });
  const target = path.join(directory, `mytrips-${now.toISOString().slice(0, 10)}.db`);
  const partial = `${target}.partiel`;
  rmSync(partial, { force: true });
  const db = new DatabaseSync(file, { timeout: 5000 });
  try {
    db.prepare('VACUUM INTO ?').run(partial);
  } finally {
    db.close();
  }
  const copy = new DatabaseSync(partial, { readOnly: true });
  try {
    const check = copy.prepare('PRAGMA integrity_check').get()?.integrity_check;
    if (check !== 'ok') throw new Error(`Sauvegarde corrompue : ${String(check)}`);
  } finally {
    copy.close();
  }
  renameSync(partial, target);
  const old = readdirSync(directory)
    .filter((name) => NAME.test(name))
    .sort()
    .slice(0, -keep);
  for (const name of old) rmSync(path.join(directory, name));
  return target;
}
