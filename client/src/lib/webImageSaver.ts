import { zipSync } from 'fflate';

import { AppError } from '@/i18n/errors';

import { ShareNeedsTap, type ImageFile, type ImageSaver, type ZipResult } from './imageSaverTypes';

/** The browser features the saver uses, injectable so tests run without a browser. */
export type BrowserEnv = {
  fetch: (url: string) => Promise<Response>;
  document: Pick<Document, 'createElement'> & { body: Pick<HTMLElement, 'appendChild'> };
  URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  navigator: {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[] }) => Promise<void>;
  };
  File: typeof File;
};

const FETCH_FAILED = 'errors.image.fetchFailed';
const SHARE_FAILED = 'errors.image.shareFailed';
const REVOKE_AFTER_MS = 1000;
/** How many images a zip fetches at once. */
const ZIP_FETCH_CONCURRENCY = 4;

async function fetchBlob(env: BrowserEnv, url: string): Promise<Blob> {
  try {
    const response = await env.fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.blob();
  } catch {
    throw new AppError(FETCH_FAILED);
  }
}

async function fetchBytes(env: BrowserEnv, url: string): Promise<Uint8Array> {
  try {
    const response = await env.fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new AppError(FETCH_FAILED);
  }
}

/** `a.jpg`, `a.jpg` -> `a.jpg`, `a-2.jpg`: names inside a zip must be unique. */
export function uniqueNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf('.');
    const stem = dot === -1 ? name : name.slice(0, dot);
    const extension = dot === -1 ? '' : name.slice(dot);
    let candidate = name;
    for (let n = 2; taken.has(candidate); n += 1) candidate = `${stem}-${n}${extension}`;
    taken.add(candidate);
    return candidate;
  });
}

/** Downloads through a temporary link click and shares through the Web Share API (files). */
export function createWebImageSaver(env: BrowserEnv): ImageSaver {
  const probe = () => new env.File([], 'probe.jpg', { type: 'image/jpeg' });
  const saveBlob = (blob: Blob, filename: string) => {
    const objectUrl = env.URL.createObjectURL(blob);
    const link = env.document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    env.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => env.URL.revokeObjectURL(objectUrl), REVOKE_AFTER_MS);
  };
  return {
    canDownload: true,
    canDownloadZip: true,
    get canShare() {
      return (
        typeof env.navigator.share === 'function' &&
        typeof env.navigator.canShare === 'function' &&
        env.navigator.canShare({ files: [probe()] })
      );
    },
    async download({ url, filename }: ImageFile) {
      saveBlob(await fetchBlob(env, url), filename);
    },
    async downloadZip(images: ImageFile[], zipName: string): Promise<ZipResult> {
      const names = uniqueNames(images.map((image) => image.filename));
      const bytes: (Uint8Array | null)[] = images.map(() => null);
      let next = 0;
      const worker = async () => {
        while (next < images.length) {
          const index = next++;
          try {
            bytes[index] = await fetchBytes(env, images[index].url);
          } catch {
            // Left out of the zip and reported; the other images carry on.
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(ZIP_FETCH_CONCURRENCY, images.length) }, worker),
      );
      const files: Record<string, Uint8Array> = {};
      const result: ZipResult = { saved: [], failed: [] };
      bytes.forEach((content, index) => {
        if (content) {
          files[names[index]] = content;
          result.saved.push(names[index]);
        } else {
          result.failed.push(names[index]);
        }
      });
      if (result.saved.length === 0) throw new AppError(FETCH_FAILED);
      // Images are already compressed (JPEG), so the zip only stores them.
      const zipped = zipSync(files, { level: 0 });
      saveBlob(new Blob([zipped as BlobPart], { type: 'application/zip' }), zipName);
      return result;
    },
    async prepareShare({ url, filename }: ImageFile) {
      const blob = await fetchBlob(env, url);
      const file = new env.File([blob], filename, { type: blob.type || 'image/jpeg' });
      return async () => {
        try {
          await env.navigator.share?.({ files: [file] });
        } catch (e) {
          // Closing the share sheet is not an error.
          if (e instanceof Error && e.name === 'AbortError') return;
          // The tap that asked to share is over (the fetch outlasted it).
          if (e instanceof Error && e.name === 'NotAllowedError') throw new ShareNeedsTap();
          throw new AppError(SHARE_FAILED);
        }
      };
    },
  };
}
