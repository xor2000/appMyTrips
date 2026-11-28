import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Vitest ne charge pas le CSS : lecture des fichiers depuis le dossier du paquet (où tourne Vitest).
const read = (path: string) => readFileSync(path, 'utf8');

describe('thème unique « Carnet clair »', () => {
  it('un seul fichier de thème, appliqué à toute la page sans attribut', () => {
    expect(readdirSync('src/lib/styles/themes')).toEqual(['carnet.css']);
    const carnet = read('src/lib/styles/themes/carnet.css');
    expect(carnet).toMatch(/^:root \{/m);
    expect(carnet).not.toContain('data-theme');
  });

  it('la feuille globale n’importe que le thème Carnet', () => {
    const imports = [...read('src/lib/styles/global.css').matchAll(/@import '([^']+)'/g)].map(
      (m) => m[1],
    );
    expect(imports.filter((path) => path?.startsWith('./themes/'))).toEqual([
      './themes/carnet.css',
    ]);
  });

  it('plus de thème mémorisé appliqué avant le premier affichage', () => {
    const html = read('src/app.html');
    expect(html).not.toContain('mytrips.theme');
    expect(html).not.toContain('data-theme');
  });
});
