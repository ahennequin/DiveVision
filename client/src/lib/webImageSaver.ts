import { AppError } from '@/i18n/errors';

import type { ImageFile, ImageSaver } from './imageSaverTypes';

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

async function fetchBlob(env: BrowserEnv, url: string): Promise<Blob> {
  try {
    const response = await env.fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.blob();
  } catch {
    throw new AppError(FETCH_FAILED);
  }
}

/** Downloads through a temporary link click and shares through the Web Share API (files). */
export function createWebImageSaver(env: BrowserEnv): ImageSaver {
  const probe = () => new env.File([], 'probe.jpg', { type: 'image/jpeg' });
  return {
    canDownload: true,
    get canShare() {
      return (
        typeof env.navigator.share === 'function' &&
        typeof env.navigator.canShare === 'function' &&
        env.navigator.canShare({ files: [probe()] })
      );
    },
    async download({ url, filename }: ImageFile) {
      const blob = await fetchBlob(env, url);
      const objectUrl = env.URL.createObjectURL(blob);
      const link = env.document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      env.document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => env.URL.revokeObjectURL(objectUrl), REVOKE_AFTER_MS);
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
          throw new AppError(SHARE_FAILED);
        }
      };
    },
  };
}
