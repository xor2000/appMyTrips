import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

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

  it('plus de thème appliqué avant le premier affichage ; l’ancienne clé est effacée', () => {
    const html = read('src/app.html');
    expect(html).not.toContain('data-theme');
    // Exécute le script en ligne de app.html avec un stockage factice.
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    const store = new Map([
      ['mytrips.theme', 'pastel-dark'],
      ['mytrips.scale', '90'],
    ]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => void store.delete(k),
    };
    const root = { style: { setProperty: vi.fn() } };
    new Function('localStorage', 'document', script)(storage, { documentElement: root });
    expect(store.has('mytrips.theme')).toBe(false);
    // La taille d'affichage reste appliquée et mémorisée.
    expect(root.style.setProperty).toHaveBeenCalledWith('--zoom', '0.9');
    expect(store.get('mytrips.scale')).toBe('90');
  });
});
