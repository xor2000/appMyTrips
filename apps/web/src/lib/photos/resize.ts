/**
 * Réduction d'une photo dans le navigateur avant l'envoi : le Worker gratuit n'a que 10 ms de CPU
 * par requête, il ne fait que ranger l'image (D1, 1 Mo au plus).
 */

/** Plus grand côté d'une photo envoyée, en pixels. */
export const PHOTO_MAX_SIDE = 1280;
/** Qualité de compression (WebP, sinon JPEG). */
const QUALITY = 0.8;
/** Taille acceptée par l'API (photos rangées dans D1). */
export const PHOTO_MAX_BYTES = 1024 * 1024;
/** Fichier choisi au-delà duquel la lecture est refusée (photo d'appareil très lourde). */
export const PHOTO_INPUT_MAX_BYTES = 40 * 1024 * 1024;

/** Dimensions réduites (jamais agrandies), proportions gardées. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/**
 * Photo réduite à 1280 px au plus, en WebP (JPEG si le navigateur ne sait pas l'encoder, ex.
 * anciens Safari). L'orientation EXIF est appliquée par `createImageBitmap`.
 */
export async function resizePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choisissez un fichier image.');
  if (file.size > PHOTO_INPUT_MAX_BYTES) throw new Error('Image trop lourde : 40 Mo au plus.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Image illisible (format non pris en charge par le navigateur).');
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, PHOTO_MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Réduction de l’image impossible.');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const webp = await toBlob(canvas, 'image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg');
  if (!blob) throw new Error('Réduction de l’image impossible.');
  if (blob.size > PHOTO_MAX_BYTES)
    throw new Error('Photo trop lourde, même réduite (1 Mo au plus).');
  return blob;
}
