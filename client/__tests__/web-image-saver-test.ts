import { AppError } from '@/i18n/errors';
import { createWebImageSaver, type BrowserEnv } from '@/lib/webImageSaver';

const IMAGE = { url: 'https://signed.test/enhanced', filename: 'divevision-x-enhanced.jpg' };

class FakeFile {
  constructor(
    readonly parts: unknown[],
    readonly name: string,
    readonly options: { type?: string },
  ) {}
}

function makeEnv(overrides: Partial<BrowserEnv> = {}) {
  const blob = { type: 'image/jpeg' } as Blob;
  const link = { href: '', download: '', click: jest.fn(), remove: jest.fn() };
  const env = {
    fetch: jest.fn().mockResolvedValue({ ok: true, blob: async () => blob }),
    document: { createElement: jest.fn(() => link), body: { appendChild: jest.fn() } },
    URL: { createObjectURL: jest.fn(() => 'blob:saved'), revokeObjectURL: jest.fn() },
    navigator: {},
    File: FakeFile as unknown as typeof File,
    ...overrides,
  } as unknown as BrowserEnv;
  return { env, link, blob };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('download', () => {
  it('fetches the image and saves it under the given file name', async () => {
    const { env, link, blob } = makeEnv();
    await createWebImageSaver(env).download(IMAGE);
    expect(env.fetch).toHaveBeenCalledWith(IMAGE.url);
    expect(env.URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(link.href).toBe('blob:saved');
    expect(link.download).toBe(IMAGE.filename);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalled();
    jest.runAllTimers();
    expect(env.URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved');
  });

  it('fails with a translated error when the fetch is refused', async () => {
    const { env, link } = makeEnv({
      fetch: jest.fn().mockResolvedValue({ ok: false, status: 403 }),
    } as Partial<BrowserEnv>);
    await expect(createWebImageSaver(env).download(IMAGE)).rejects.toMatchObject({
      i18nKey: 'errors.image.fetchFailed',
    });
    expect(link.click).not.toHaveBeenCalled();
  });

  it('fails with a translated error when the network is down', async () => {
    const { env } = makeEnv({ fetch: jest.fn().mockRejectedValue(new TypeError('offline')) } as Partial<BrowserEnv>);
    await expect(createWebImageSaver(env).download(IMAGE)).rejects.toBeInstanceOf(AppError);
  });
});

describe('share', () => {
  it('is unavailable where the browser has no Web Share API', () => {
    expect(createWebImageSaver(makeEnv().env).canShare).toBe(false);
  });

  it('is unavailable where the browser cannot share files', () => {
    const { env } = makeEnv({ navigator: { share: jest.fn(), canShare: () => false } });
    expect(createWebImageSaver(env).canShare).toBe(false);
  });

  it('is available where the browser can share a JPEG file', () => {
    const canShare = jest.fn(() => true);
    const { env } = makeEnv({ navigator: { share: jest.fn(), canShare } });
    expect(createWebImageSaver(env).canShare).toBe(true);
    const probe = (canShare.mock.calls as unknown as [{ files: FakeFile[] }][])[0][0].files[0];
    expect(probe.options.type).toBe('image/jpeg');
  });

  it('shares the fetched image as a named file', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const { env } = makeEnv({ navigator: { share, canShare: () => true } });
    const open = await createWebImageSaver(env).prepareShare(IMAGE);
    expect(env.fetch).toHaveBeenCalledWith(IMAGE.url);
    await open();
    const file = share.mock.calls[0][0].files[0] as FakeFile;
    expect(file.name).toBe(IMAGE.filename);
    expect(file.options.type).toBe('image/jpeg');
  });

  it('opens the share sheet within the tap, without fetching again', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const { env } = makeEnv({ navigator: { share, canShare: () => true } });
    const open = await createWebImageSaver(env).prepareShare(IMAGE);
    const opening = open();
    expect(share).toHaveBeenCalledTimes(1);
    expect(env.fetch).toHaveBeenCalledTimes(1);
    await opening;
  });

  it('treats closing the share sheet as nothing to report', async () => {
    const share = jest.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    const { env } = makeEnv({ navigator: { share, canShare: () => true } });
    const open = await createWebImageSaver(env).prepareShare(IMAGE);
    await expect(open()).resolves.toBeUndefined();
  });

  it('reports any other share failure', async () => {
    const share = jest.fn().mockRejectedValue(new Error('denied'));
    const { env } = makeEnv({ navigator: { share, canShare: () => true } });
    const open = await createWebImageSaver(env).prepareShare(IMAGE);
    await expect(open()).rejects.toMatchObject({ i18nKey: 'errors.image.shareFailed' });
  });

  it('reports a fetch failure before opening the share sheet', async () => {
    const share = jest.fn();
    const { env } = makeEnv({
      fetch: jest.fn().mockRejectedValue(new TypeError('offline')),
      navigator: { share, canShare: () => true },
    } as Partial<BrowserEnv>);
    await expect(createWebImageSaver(env).prepareShare(IMAGE)).rejects.toMatchObject({
      i18nKey: 'errors.image.fetchFailed',
    });
    expect(share).not.toHaveBeenCalled();
  });
});
