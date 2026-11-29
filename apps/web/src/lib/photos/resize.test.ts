import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_SIDE, fitWithin } from './resize.ts';

describe('fitWithin', () => {
  it('réduit le plus grand côté à la limite, en gardant les proportions', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
  });

  it('ne grandit jamais une petite image', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('arrondit et garde au moins un pixel', () => {
    expect(fitWithin(10_000, 3, 1600)).toEqual({ width: 1600, height: 1 });
  });

  it('limite par défaut : 1280 px', () => {
    expect(PHOTO_MAX_SIDE).toBe(1280);
  });
});
