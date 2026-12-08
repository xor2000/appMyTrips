// Construit l'API Node.js dans dist/ : serveur, commandes et migrations, sans node_modules.
import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.join(import.meta.dirname, '..');
const outdir = path.join(root, 'dist');
rmSync(outdir, { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: { server: 'src/node/server.ts', cli: 'src/node/cli.ts' },
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // Dépendances CommonJS éventuelles dans un module ES.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  sourcemap: true,
  logLevel: 'info',
});
cpSync(path.join(root, 'migrations'), path.join(outdir, 'migrations'), { recursive: true });
