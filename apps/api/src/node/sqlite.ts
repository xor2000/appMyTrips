import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * Base SQLite locale (node:sqlite) derrière l'interface D1 utilisée par l'API : `prepare`, `bind`,
 * `first`, `all`, `run`, `batch` et `exec`. Les routes et les requêtes sont ainsi les mêmes dans le
 * runtime Workers (développement, tests) et sur le serveur Node.js (production).
 */

/** Conversions que D1 fait lui-même : booléens en 0 / 1, ArrayBuffer en octets. */
function toSql(value: unknown): SQLInputValue {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (value === undefined) throw new TypeError('Valeur SQL indéfinie (undefined)');
  return value as SQLInputValue;
}

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): Statement {
    return new Statement(this.db, this.sql, values.map(toSql));
  }

  /** Exécution synchrone : aucune autre requête ne peut s'intercaler dans un lot. */
  execute() {
    const start = performance.now();
    const statement = this.db.prepare(this.sql);
    let results: Record<string, unknown>[] = [];
    let changes: number;
    let lastRowId = 0;
    if (statement.columns().length > 0) {
      // SELECT, ou écriture avec RETURNING. total_changes() ne bouge que si des lignes changent.
      const before = this.totalChanges();
      results = statement.all(...this.values).map((row) => ({ ...row }));
      changes = this.totalChanges() - before;
    } else {
      const info = statement.run(...this.values);
      changes = Number(info.changes);
      lastRowId = Number(info.lastInsertRowid);
    }
    return {
      success: true as const,
      results,
      meta: { changes, last_row_id: lastRowId, duration: performance.now() - start },
    };
  }

  private totalChanges(): number {
    return Number(this.db.prepare('SELECT total_changes() AS n').get()?.n ?? 0);
  }

  async run() {
    return this.execute();
  }

  async all() {
    return this.execute();
  }

  async first(column?: string) {
    const row = this.execute().results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`Colonne absente du résultat : ${column}`);
    return row[column];
  }
}

/** Exécute `work` dans une transaction : tout est enregistré, ou rien. */
export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: true, timeout: 5000 });
  // WAL : les sauvegardes lisent sans bloquer. FULL : une coupure ne perd aucune écriture validée.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
  return db;
}

/** Vue « D1 » d'une base SQLite, limitée à ce que l'API utilise. */
export function asD1(db: DatabaseSync): D1Database {
  const d1 = {
    prepare: (sql: string) => new Statement(db, sql),
    batch: async (statements: Statement[]) =>
      transaction(db, () => statements.map((statement) => statement.execute())),
    exec: async (sql: string) => {
      db.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return d1 as unknown as D1Database;
}
