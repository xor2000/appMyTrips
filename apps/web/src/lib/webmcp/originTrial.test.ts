import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Jeton de l'origin trial de Chrome, dans `app.html` : un octet de version, 64 octets de signature,
 * la longueur du contenu sur 4 octets, puis le contenu en JSON.
 */
function trialPayload(token: string): { origin: string; feature: string; expiry: number } {
  const bytes = Buffer.from(token, 'base64');
  const length = bytes.readUInt32BE(65);
  expect(bytes.length).toBe(69 + length);
  return JSON.parse(bytes.subarray(69).toString('utf8'));
}

describe('jeton de l’origin trial WebMCP', () => {
  it('est dans la page, pour WebMCP et l’adresse du site déployé', () => {
    const html = readFileSync('src/app.html', 'utf8');
    const token = /<meta\s+http-equiv="origin-trial"\s+content="([^"]+)"/.exec(html)?.[1];
    expect(token).toBeDefined();
    const payload = trialPayload(token!);
    expect(payload.feature).toMatch(/webmcp/i);
    expect(payload.origin).toBe('https://mytrips.dev-workshop-net.workers.dev:443');
  });
});
