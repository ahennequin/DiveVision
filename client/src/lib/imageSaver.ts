import type { ImageSaver } from './imageSaverTypes';
import { createWebImageSaver } from './webImageSaver';

export type { ImageFile, ImageSaver, ZipResult } from './imageSaverTypes';

/** The web saver: a download through the browser, Share where the browser can share files. */
export const imageSaver: ImageSaver = createWebImageSaver({
  fetch: (url) => fetch(url),
  document,
  URL,
  navigator,
  File,
});
