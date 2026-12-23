import type { Photo } from './photos';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A readable file name for a Photo's image, e.g. `divevision-2026-10-01-1432-enhanced.jpg`: the
 * upload time (UTC) and which image it is. The Enhanced Image is always a JPEG; the Original
 * keeps the extension it was uploaded with.
 */
export function photoFilename(photo: Photo, kind: 'original' | 'enhanced'): string {
  const d = new Date(photo.created_at);
  const stamp = Number.isNaN(d.getTime())
    ? photo.id.slice(0, 8)
    : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
  const extension = kind === 'enhanced' ? 'jpg' : originalExtension(photo.original_path);
  return `divevision-${stamp}-${kind}.${extension}`;
}

function originalExtension(path: string): string {
  const match = /\.([a-z0-9]{2,5})$/i.exec(path);
  return match ? match[1].toLowerCase() : 'jpg';
}
