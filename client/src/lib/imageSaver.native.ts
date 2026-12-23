import type { ImageSaver } from './imageSaverTypes';

export type { ImageFile, ImageSaver } from './imageSaverTypes';

/**
 * Native has no saver yet (camera roll and share sheet are ticket P3-4), so the Photo screen
 * shows no Download or Share button there. Implement `ImageSaver` here to add them.
 */
export const imageSaver: ImageSaver = {
  canDownload: false,
  canShare: false,
  canDownloadZip: false,
  download: () => Promise.reject(new Error('Saving images is not available on this platform')),
  downloadZip: () => Promise.reject(new Error('Saving images is not available on this platform')),
  prepareShare: () => Promise.reject(new Error('Sharing images is not available on this platform')),
};
