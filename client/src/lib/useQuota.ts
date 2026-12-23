import { useEffect, useState } from 'react';

import type { Quota } from '@/api/client';

import { getApi } from './api';

/**
 * The User's usage from `GET /quota/`, read once on mount. It is null until the answer arrives and
 * stays null when the route fails: the Account screen then simply leaves usage out.
 */
export function useQuota(): Quota | null {
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    let live = true;
    // `Promise.resolve().then` also catches a client that throws before returning a promise.
    Promise.resolve()
      .then(() => getApi().getQuota())
      .then(
        (next) => live && setQuota(next),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, []);
  return quota;
}
