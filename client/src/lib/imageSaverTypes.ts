/** One image to save or share: where to fetch it, and the file name to give it. */
export type ImageFile = { url: string; filename: string };

/**
 * What a platform can do with an image. The Photo screen only talks to this interface, so the
 * native camera roll and share sheet (ticket P3-4) plug in by implementing it in
 * `imageSaver.native.ts`; the screen does not change.
 */
export interface ImageSaver {
  /** Whether this platform can save an image to a file. Download buttons render only if true. */
  readonly canDownload: boolean;
  /** Whether this platform can share an image file. The Share button renders only if true. */
  readonly canShare: boolean;
  /** Fetches the image and saves it under `filename`. Rejects with an `AppError` on failure. */
  download(image: ImageFile): Promise<void>;
  /**
   * Fetches the image ahead of the tap and resolves to a function that opens the share sheet at
   * once: a browser only lets a page share during the tap itself, which a fetch can outlast.
   * Rejects with an `AppError` if the fetch fails; the opener resolves quietly if the User
   * dismisses the sheet.
   */
  prepareShare(image: ImageFile): Promise<() => Promise<void>>;
}
