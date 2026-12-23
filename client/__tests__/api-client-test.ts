import { ApiError, createApiClient } from '@/api/client';

const BASE_URL = 'https://api.test';
const PHOTO_ID = '22222222-2222-4222-8222-222222222222';

function setup({ token = 'access-token' as string | null, status = 202, body = {} as object } = {}) {
  const requests: Request[] = [];
  const fetch = jest.fn(async (input: Request) => {
    requests.push(input);
    return new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const api = createApiClient({
    baseUrl: BASE_URL,
    getAccessToken: async () => token,
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { api, fetch, requests };
}

describe('createApiClient', () => {
  it('uploads the photo as multipart form data with the bearer token', async () => {
    const { api, requests } = setup({ body: { id: PHOTO_ID, status: 'pending' } });
    const file = new Blob(['jpeg bytes'], { type: 'image/jpeg' });

    await expect(api.uploadPhoto(file, 'reef.jpg')).resolves.toEqual({
      id: PHOTO_ID,
      status: 'pending',
    });

    const [request] = requests;
    expect(request.method).toBe('POST');
    expect(request.url).toBe(`${BASE_URL}/photos/`);
    expect(request.headers.get('Authorization')).toBe('Bearer access-token');
    // React Native's FormData type has no `get`; Jest runs on Node's.
    const form = (await request.formData()) as unknown as { get(name: string): File };
    const sent = form.get('file');
    expect(sent.name).toBe('reef.jpg');
    expect(await sent.text()).toBe('jpeg bytes');
  });

  it('reports the status and machine-readable code, not the server sentence', async () => {
    const { api } = setup({
      status: 429,
      body: { detail: 'You have reached the limit', code: 'daily_upload_limit_reached' },
    });
    const upload = api.uploadPhoto(new Blob(['x']), 'big.jpg');
    const error = await upload.catch((e: unknown) => e);
    expect(error).toEqual(new ApiError(429, 'daily_upload_limit_reached'));
    expect((error as Error).message).not.toContain('You have reached');
  });

  it('carries the Retry-After seconds of a refused upload', async () => {
    const fetch = jest.fn(
      async () =>
        new Response(JSON.stringify({ detail: 'x', code: 'daily_upload_limit_reached' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '1800' },
        }),
    );
    const api = createApiClient({
      baseUrl: BASE_URL,
      getAccessToken: async () => 'access-token',
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    await expect(api.uploadPhoto(new Blob(['x']), 'a.jpg')).rejects.toMatchObject({
      status: 429,
      code: 'daily_upload_limit_reached',
      retryAfter: 1800,
    });
  });

  it('reads the quota', async () => {
    const usage = {
      photos_stored: 3,
      photos_limit: 50,
      uploads_today: 2,
      uploads_limit: 10,
      resets_at: '2026-12-24T00:00:00Z',
    };
    const { api, requests } = setup({ status: 200, body: usage });
    await expect(api.getQuota()).resolves.toEqual(usage);
    expect(requests[0].url).toBe(`${BASE_URL}/quota/`);
    expect(requests[0].headers.get('Authorization')).toBe('Bearer access-token');
  });

  it('reports a failing quota read', async () => {
    const { api } = setup({ status: 502, body: { detail: 'Could not read the quota' } });
    await expect(api.getQuota()).rejects.toMatchObject({ status: 502 });
  });

  it('reports a status alone when the body has no code', async () => {
    const { api } = setup({ status: 413, body: { detail: 'Image is too large' } });
    const upload = api.uploadPhoto(new Blob(['x']), 'big.jpg');
    await expect(upload).rejects.toMatchObject({ status: 413, code: undefined });
  });

  it('never calls the API when signed out', async () => {
    const { api, fetch } = setup({ token: null });
    await expect(api.deleteAccount()).rejects.toMatchObject({ status: 401 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('deletes a photo by id', async () => {
    const { api, requests } = setup({ status: 204 });
    await api.deletePhoto(PHOTO_ID);
    expect(requests[0].method).toBe('DELETE');
    expect(requests[0].url).toBe(`${BASE_URL}/photos/${PHOTO_ID}/`);
    expect(requests[0].headers.get('Authorization')).toBe('Bearer access-token');
  });

  it('reports a photo that is gone', async () => {
    const { api } = setup({ status: 404, body: { detail: 'Photo not found' } });
    await expect(api.deletePhoto(PHOTO_ID)).rejects.toEqual(new ApiError(404));
  });

  it('deletes the account', async () => {
    const { api, requests } = setup({ status: 204 });
    await api.deleteAccount();
    expect(requests[0].method).toBe('DELETE');
    expect(requests[0].url).toBe(`${BASE_URL}/account/`);
  });
});
