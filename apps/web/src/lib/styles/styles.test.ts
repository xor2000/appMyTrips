import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// Vitest ne charge pas le CSS : lecture des fichiers depuis le dossier du paquet (où tourne Vitest).
const read = (path: string) => readFileSync(path, 'utf8');

/** Rapport de contraste WCAG entre deux couleurs « #rrggbb ». */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('contrastes du thème', () => {
  const token = (name: string) => {
    const value = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(
      read('src/lib/styles/themes/carnet.css'),
    )?.[1];
    if (!value) throw new Error(`jeton --${name} absent`);
    return value;
  };

  it('alerte ambre : texte --warn-strong sur --warn-soft et texte blanc sur --warn-strong (4,5:1)', () => {
    expect(contrast(token('warn-strong'), token('warn-soft'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('on-warn'), token('warn-strong'))).toBeGreaterThanOrEqual(4.5);
  });

  it('le bandeau d’alerte du jour écrit en --warn-strong, pas en --warn', () => {
    const banner = /\.banner \{[^}]*\}/.exec(
      read('src/lib/components/schedule/DaySummary.svelte'),
    )?.[0];
    expect(banner).toContain('color: var(--warn-strong)');
  });
});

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
