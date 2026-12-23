import createClient, { type Middleware } from 'openapi-fetch';

import type { components, paths } from './schema';

export type PhotoCreated = components['schemas']['PhotoCreated'];
export type Quota = components['schemas']['Quota'];

/** What `FormData.append` takes for a file: a web `Blob`, or a native `{ uri, name, type }`. */
export type UploadFile = Blob | { uri: string; name: string; type: string };

export class ApiError extends Error {
  /**
   * `status` and the server's machine-readable `code` (when it sends one) pick the text the
   * User sees (`describeError`); the server's own sentence is never shown. `retryAfter` is the
   * `Retry-After` header of a refused upload, in seconds.
   */
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly retryAfter?: number,
  ) {
    super(`API request failed (${status}${code ? `, ${code}` : ''})`);
    this.name = 'ApiError';
  }
}

type ApiClientOptions = {
  baseUrl: string;
  /** The User's current Supabase access token, or null when signed out. */
  getAccessToken: () => Promise<string | null>;
  fetch?: typeof fetch;
};

function errorCode(body: unknown): string | undefined {
  const code = (body as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get('Retry-After');
  const seconds = value === null || value.trim() === '' ? NaN : Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

/**
 * The DiveVision API, typed from FastAPI's OpenAPI schema (`schema.d.ts`).
 *
 * Only uploads, deletions and the quota read go through it; the client reads its Photos
 * straight from Supabase (see `lib/photos.ts`).
 */
export function createApiClient({ baseUrl, getAccessToken, fetch: fetchImpl }: ApiClientOptions) {
  const client = createClient<paths>({ baseUrl, fetch: fetchImpl });

  const auth: Middleware = {
    async onRequest({ request }) {
      const token = await getAccessToken();
      if (token === null) {
        throw new ApiError(401);
      }
      request.headers.set('Authorization', `Bearer ${token}`);
      return request;
    },
  };
  client.use(auth);

  return {
    /** Store an Original and queue its enhancement; resolves once it is `pending`. */
    async uploadPhoto(file: UploadFile, fileName: string): Promise<PhotoCreated> {
      const { data, error, response } = await client.POST('/photos/', {
        // The schema types the binary part as a string; the serializer below
        // sends the real file as multipart form data.
        body: { file: file as unknown as string },
        bodySerializer() {
          const form = new FormData();
          // React Native's FormData takes `{ uri, name, type }` for files.
          form.append('file', file as Blob, fileName);
          return form;
        },
      });
      if (data === undefined) {
        throw new ApiError(response.status, errorCode(error), retryAfterSeconds(response));
      }
      return data;
    },

    /** The User's usage of the two upload limits. */
    async getQuota(): Promise<Quota> {
      const { data, error, response } = await client.GET('/quota/');
      if (data === undefined) {
        throw new ApiError(response.status, errorCode(error));
      }
      return data;
    },

    async deletePhoto(photoId: string): Promise<void> {
      const { error, response } = await client.DELETE('/photos/{photo_id}/', {
        params: { path: { photo_id: photoId } },
      });
      if (!response.ok) {
        throw new ApiError(response.status, errorCode(error));
      }
    },

    /** Erase the User's account, Photos included. */
    async deleteAccount(): Promise<void> {
      const { error, response } = await client.DELETE('/account/');
      if (!response.ok) {
        throw new ApiError(response.status, errorCode(error));
      }
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
