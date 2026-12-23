/** One image to save or share: where to fetch it, and the file name to give it. */
export type ImageFile = { url: string; filename: string };

/** What a zip download did: the file names that went into the zip, and those that could not be fetched. */
export type ZipResult = { saved: string[]; failed: string[] };

/**
 * What a platform can do with an image. The Photo screen and the gallery only talk to this
 * interface, so the native camera roll and share sheet (ticket P3-4) plug in by implementing it in
 * `imageSaver.native.ts`; the screens do not change.
 */
export interface ImageSaver {
  /** Whether this platform can save an image to a file. Download buttons render only if true. */
  readonly canDownload: boolean;
  /** Whether this platform can share an image file. The Share button renders only if true. */
  readonly canShare: boolean;
  /** Whether this platform can build a zip of several images. The gallery's select mode needs it. */
  readonly canDownloadZip: boolean;
  /** Fetches the image and saves it under `filename`. Rejects with an `AppError` on failure. */
  download(image: ImageFile): Promise<void>;
  /**
   * Fetches the image ahead of the tap and resolves to a function that opens the share sheet at
   * once: a browser only lets a page share during the tap itself, which a fetch can outlast.
   * Rejects with an `AppError` if the fetch fails; the opener resolves quietly if the User
   * dismisses the sheet.
   */
  prepareShare(image: ImageFile): Promise<() => Promise<void>>;
  /**
   * Fetches the images, zips them under their file names (a repeated name gets a `-2` suffix) and
   * saves the zip as `zipName`. An image that cannot be fetched is left out and reported in
   * `failed` without losing the rest. Rejects with an `AppError` only if none could be fetched.
   */
  downloadZip(images: ImageFile[], zipName: string): Promise<ZipResult>;
}
