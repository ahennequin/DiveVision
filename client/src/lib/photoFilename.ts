import type { Photo } from './photos';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A readable file name for a Photo's image, e.g. `divevision-2026-10-01-1432-enhanced.jpg`: the
 * upload time (UTC) and which image it is. The Enhanced Image is always a JPEG; the Original
 * keeps the extension it was uploaded with.
 */
export function photoFilename(photo: Photo, kind: 'original' | 'enhanced'): string {
  const d = new Date(photo.created_at);
  const stamp = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
  const extension =
    kind === 'enhanced' ? 'jpg' : photo.original_path.split('.').pop()?.toLowerCase();
  return `divevision-${stamp}-${kind}.${extension}`;
}
