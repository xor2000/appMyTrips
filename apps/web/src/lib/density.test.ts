import { describe, expect, it } from 'vitest';
import { DENSITIES, DENSITY_KEY, readDensity, saveDensity } from './density';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const blocked = {
  getItem: () => {
    throw new Error('bloqué');
  },
  setItem: () => {
    throw new Error('bloqué');
  },
  removeItem: () => {
    throw new Error('bloqué');
  },
};

describe('taille des lieux de la journée', () => {
  it('propose « Normal » puis « Compact »', () => {
    expect(DENSITIES.map((d) => d.id)).toEqual(['normal', 'compact']);
    expect(DENSITIES.map((d) => d.label)).toEqual(['Normal', 'Compact']);
  });

  it('lit la taille mémorisée ; « normal » par défaut, si inconnue ou si le stockage est bloqué', () => {
    expect(readDensity(memoryStorage({ [DENSITY_KEY]: 'compact' }))).toBe('compact');
    expect(readDensity(memoryStorage())).toBe('normal');
    expect(readDensity(memoryStorage({ [DENSITY_KEY]: 'géant' }))).toBe('normal');
    expect(readDensity(blocked)).toBe('normal');
  });

  it('mémorise le choix, sans erreur si le stockage est bloqué', () => {
    const storage = memoryStorage();
    saveDensity('compact', storage);
    expect(storage.getItem(DENSITY_KEY)).toBe('compact');
    expect(() => saveDensity('normal', blocked)).not.toThrow();
  });
});
