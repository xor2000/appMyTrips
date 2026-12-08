// Construit le serveur Node.js et l'installe avec le front (déjà construit par `pnpm build`) à
// travers ssh (deploy/install.sh).
// MYTRIPS_SSH : arguments de ssh jusqu'au serveur, par exemple « -J hote debian@10.0.0.2 ».
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const target = process.env.MYTRIPS_SSH?.trim().split(/\s+/);
if (!target?.[0]) {
  console.error('MYTRIPS_SSH manquant (voir deploy/README.md)');
  process.exit(1);
}
const windows = process.platform === 'win32';
// Le ssh de Windows est le seul à voir l'agent qui détient les clés (pas celui de Git Bash).
const system = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32');
const ssh = windows ? path.join(system, 'OpenSSH', 'ssh.exe') : 'ssh';
const tar = windows ? path.join(system, 'tar.exe') : 'tar';

execFileSync(process.execPath, [path.join(root, 'apps/api/scripts/build-node.mjs')], {
  stdio: 'inherit',
});
const archive = execFileSync(
  tar,
  [
    ...['-czf', '-', '-C', path.join(root, 'apps/api'), 'dist'],
    ...['-C', path.join(root, 'apps/web'), 'build', '-C', root, 'deploy'],
  ],
  { maxBuffer: 64 * 1024 * 1024 },
);
const remote =
  'set -e; rm -rf ~/mytrips-depot; mkdir ~/mytrips-depot; tar -xzf - -C ~/mytrips-depot; ' +
  'sudo bash ~/mytrips-depot/deploy/install.sh; rm -rf ~/mytrips-depot';
const result = spawnSync(ssh, ['-o', 'BatchMode=yes', ...target, remote], {
  input: archive,
  stdio: ['pipe', 'inherit', 'inherit'],
});
process.exit(result.status ?? 1);
