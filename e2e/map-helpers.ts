import type { Page } from '@playwright/test';

/** Accès de test exposés par la carte (TripMap.svelte) : les lieux sont dessinés en WebGL. */
export interface MapTestWindow {
  __mapPoisForTests?: () => {
    id: string;
    name: string;
    active: boolean;
    /** Image de l'icône du type, et si elle est chargée (pas l'image vide de secours). */
    icon: string;
    iconReady: boolean;
  }[];
  __mapProjectForTests?: (lngLat: [number, number]) => { x: number; y: number };
  __mapZoomForTests?: () => number;
  /** Zones dessinées sur la carte (couche WebGL) : identifiant, couleur réelle et opacité. */
  __mapZonesForTests?: () => { id: string; color: string; opacity: number }[];
  /** Zone en cours de tracé ou de modification : nombre de sommets, ou null. */
  __mapZoneDraftForTests?: () => { vertices: number } | null;
  /** Présence d'une couche dans le style courant (ex. calque `hiking`). */
  __mapHasLayerForTests?: (id: string) => boolean;
}

/** Position à l'écran d'un point géographique de la carte (zoom CSS compris). */
async function screenPoint(page: Page, lngLat: [number, number]) {
  const point = await page.evaluate(
    (position) => (window as MapTestWindow).__mapProjectForTests?.(position),
    lngLat,
  );
  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  // Taille d'affichage (zoom CSS) : la boîte est à l'écran, la projection en pixels de la carte.
  const width = await canvas.evaluate((el) => (el as HTMLElement).offsetWidth);
  if (!point || !box) throw new Error('carte indisponible');
  const ratio = box.width / width;
  return { x: box.x + point.x * ratio, y: box.y + point.y * ratio };
}

/** Clic (ou clic droit, double-clic) sur la carte, à l'endroit d'un point géographique. */
export async function clickMapAt(
  page: Page,
  lngLat: [number, number],
  options: { button?: 'left' | 'right'; clickCount?: number } = {},
) {
  const { x, y } = await screenPoint(page, lngLat);
  await page.mouse.click(x, y, options);
}

/** Glisser sur la carte d'un point géographique à un autre (sommet d'une zone…). */
export async function dragMap(page: Page, from: [number, number], to: [number, number]) {
  const start = await screenPoint(page, from);
  const end = await screenPoint(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
}

/**
 * Attend que la carte soit immobile (cadrage terminé) : un clic pendant une animation tombe
 * ailleurs que prévu, ou se perd.
 */
export async function waitMapStill(page: Page, lngLat: [number, number]) {
  await page.waitForFunction(
    () => typeof (window as MapTestWindow).__mapProjectForTests === 'function',
  );
  for (let i = 0; i < 50; i++) {
    const still = await page.evaluate(async (position) => {
      const project = (window as MapTestWindow).__mapProjectForTests!;
      const before = project(position);
      await new Promise((resolve) => setTimeout(resolve, 200));
      const after = project(position);
      return before.x === after.x && before.y === after.y;
    }, lngLat);
    if (still) return;
  }
  throw new Error('la carte ne s’immobilise pas');
}

/**
 * Glisser au doigt sur la carte (tablette) : événements tactiles envoyés par le protocole de
 * Chromium (`Input.dispatchTouchEvent`), sans émulation d'appareil mobile.
 */
export async function touchDragMap(page: Page, from: [number, number], to: [number, number]) {
  const start = await screenPoint(page, from);
  const end = await screenPoint(page, to);
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    p: { x: number; y: number } | null,
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: p ? [{ x: p.x, y: p.y }] : [],
    });
  await touch('touchStart', start);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', {
      x: start.x + ((end.x - start.x) * i) / 8,
      y: start.y + ((end.y - start.y) * i) / 8,
    });
  }
  await touch('touchEnd', null);
  await cdp.detach();
}
