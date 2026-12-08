import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const COMPRESSED = new Set(['.css', '.html', '.js', '.json', '.mjs', '.svg']);

interface Asset {
  body: Uint8Array<ArrayBuffer>;
  gzip?: Uint8Array<ArrayBuffer>;
  headers: Record<string, string>;
}

/**
 * Sert le build du front, chargé en mémoire au démarrage (moins de 3 Mo) : aucun chemin demandé par
 * le visiteur n'atteint le disque. Une route inconnue reçoit index.html (SPA), sauf sous /_app/.
 */
export function createFront(directory: string): (request: Request) => Response {
  const assets = new Map<string, Asset>();
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const url = `/${path.relative(directory, file).split(path.sep).join('/')}`;
    const extension = path.extname(file);
    const body = new Uint8Array(readFileSync(file));
    assets.set(url, {
      body,
      ...(COMPRESSED.has(extension) && { gzip: new Uint8Array(gzipSync(body)) }),
      headers: {
        'content-type': TYPES[extension] ?? 'application/octet-stream',
        'cache-control': url.startsWith('/_app/immutable/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
        // Faible : la même valeur sert aux versions compressée et non compressée.
        etag: `W/"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`,
        'x-content-type-options': 'nosniff',
        vary: 'accept-encoding',
      },
    });
  }
  const index = assets.get('/index.html');
  if (!index) throw new Error(`Front absent : ${path.join(directory, 'index.html')}`);

  return (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const { pathname } = new URL(request.url);
    const asset = assets.get(pathname) ?? (pathname.startsWith('/_app/') ? undefined : index);
    if (!asset) return new Response('Introuvable', { status: 404 });
    const headers = new Headers(asset.headers);
    if (request.headers.get('if-none-match') === asset.headers.etag) {
      return new Response(null, { status: 304, headers });
    }
    const gzip = /\bgzip\b/.test(request.headers.get('accept-encoding') ?? '') && asset.gzip;
    if (gzip) headers.set('content-encoding', 'gzip');
    const body = gzip || asset.body;
    headers.set('content-length', String(body.byteLength));
    return new Response(request.method === 'HEAD' ? null : body, { headers });
  };
}
