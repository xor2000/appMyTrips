import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { resetLinkSql, unbanIpSql } from '../../scripts/sql.mjs';
import { backup } from './backup';
import { countRows, importDump } from './import';
import { openDatabase } from './sqlite';

// Commandes d'administration, à lancer sur le serveur (voir deploy/README.md).
const USAGE = `Usage : mytrips <commande>
  reset-link <email>   lien de réinitialisation du mot de passe (24 h, usage unique)
  unban-ip <ip>        réactive une adresse IP bannie
  backup               sauvegarde du jour dans BACKUP_DIR
  import <export.sql>  crée la base à partir d'un export D1 (base absente seulement)
  count                nombre de lignes par table`;

const [command, argument] = process.argv.slice(2);
const file = process.env.DB_FILE;
if (!file) throw new Error('DB_FILE manquant (chemin de la base SQLite)');

if (command === 'reset-link' && argument) {
  const origin = process.env.PUBLIC_URL;
  if (!origin) throw new Error('PUBLIC_URL manquant (adresse du site)');
  const token = randomBytes(32).toString('base64url');
  const sql = await resetLinkSql(argument, token, new Date());
  if (openDatabase(file).prepare(sql).all().length !== 1) {
    console.error(`Aucun compte pour ${argument} (rien n'a été créé).`);
    process.exit(1);
  }
  console.log(
    `Lien de réinitialisation (24 h, usage unique) :\n${origin}/reinitialisation/${token}`,
  );
} else if (command === 'unban-ip' && argument) {
  openDatabase(file).exec(unbanIpSql(argument));
  console.log(`Adresse ${argument} réactivée.`);
} else if (command === 'backup') {
  const directory = process.env.BACKUP_DIR ?? path.join(path.dirname(file), 'backups');
  console.log(`Sauvegarde : ${backup(file, directory, new Date())}`);
} else if (command === 'import' && argument) {
  console.log(JSON.stringify(importDump(argument, file), null, 2));
} else if (command === 'count') {
  console.log(JSON.stringify(countRows(openDatabase(file)), null, 2));
} else {
  console.error(USAGE);
  process.exit(1);
}
