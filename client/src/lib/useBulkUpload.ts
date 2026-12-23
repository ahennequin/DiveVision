import { useCallback, useEffect, useRef, useState } from 'react';

import type { UploadFile } from '@/api/client';

import { getApi } from './api';
import type { PickResult } from './pickPhoto';

/** A file of the running batch that has not finished uploading. */
export type PendingUpload = {
  key: number;
  /** A preview of the file for its tile, when the platform can make one. */
  uri?: string;
  /** 1-based place among the files being uploaded. */
  position: number;
  uploading: boolean;
};

export type Batch = { total: number; pending: PendingUpload[] };

type Options = {
  /** Take a refused upload (429) into account; false when the error is not a limit refusal. */
  refuse: (error: unknown) => boolean;
  /** One photo is stored: re-read the usage and the gallery. */
  onUploaded: (id: string) => void;
  /** The batch is over. `openId` is the one photo of a single-photo upload, to open. */
  onFinished?: (openId: string | null) => void;
};

type BulkUpload = {
  /** The files still to upload (the first is being sent), or null when idle. */
  batch: Batch | null;
  /** Photos of the last batch left unsent because a limit was hit (the refused one included). */
  skipped: number;
  /** What kept files out of the last batch, in order: refused formats, failed uploads. */
  errors: unknown[];
  start: (results: PickResult[]) => Promise<void>;
  /** Stop after the photo being sent; the rest are dropped without being reported. */
  cancel: () => void;
  /** Forget what the last batch left out (skipped photos, errors). */
  clear: () => void;
};

/** A preview URI for a file: its own on a phone, an object URL on the web. */
function previewOf(file: UploadFile): { uri?: string; revoke: boolean } {
  if ('uri' in file) return { uri: file.uri, revoke: false };
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      return { uri: URL.createObjectURL(file), revoke: true };
    } catch {
      return { revoke: false };
    }
  }
  return { revoke: false };
}

/**
 * Upload several photos one after another (ticket C12). Each file is sent on its own; one that is
 * refused for another reason than a limit is reported and the next is sent. A limit refusal
 * (429) stops the batch: nothing more is sent and the remaining photos are counted as skipped.
 */
export function useBulkUpload({ refuse, onUploaded, onFinished }: Options): BulkUpload {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [errors, setErrors] = useState<unknown[]>([]);
  const cancelled = useRef(false);
  const running = useRef(false);
  const previews = useRef<string[]>([]);
  // The callbacks change every render; a batch outlives many renders.
  const latest = useRef({ refuse, onUploaded, onFinished });
  useEffect(() => {
    latest.current = { refuse, onUploaded, onFinished };
  });
  useEffect(
    () => () => {
      cancelled.current = true;
      previews.current.forEach((uri) => URL.revokeObjectURL(uri));
    },
    [],
  );

  const start = useCallback(async (results: PickResult[]) => {
    if (running.current) return;
    running.current = true;
    cancelled.current = false;
    setSkipped(0);

    const failed: unknown[] = [];
    const queue: { key: number; photo: Extract<PickResult, { photo: unknown }>['photo'] }[] = [];
    results.forEach((result, key) => {
      if ('error' in result) failed.push(result.error);
      else queue.push({ key, photo: result.photo });
    });
    setErrors(failed);

    const pending: PendingUpload[] = queue.map(({ key, photo }, i) => {
      const preview = previewOf(photo.file);
      if (preview.revoke && preview.uri) previews.current.push(preview.uri);
      return { key, uri: preview.uri, position: i + 1, uploading: false };
    });
    const total = pending.length;
    let openId: string | null = null;

    try {
      for (let i = 0; i < total; i += 1) {
        if (cancelled.current) break;
        setBatch({
          total,
          pending: pending.slice(i).map((p, j) => ({ ...p, uploading: j === 0 })),
        });
        try {
          const created = await getApi().uploadPhoto(queue[i].photo.file, queue[i].photo.name);
          if (total === 1) openId = created.id;
          latest.current.onUploaded(created.id);
        } catch (e) {
          if (latest.current.refuse(e)) {
            // One photo refused on its own was the whole request; nothing was skipped.
            if (total > 1) setSkipped(total - i);
            break;
          }
          failed.push(e);
          setErrors([...failed]);
        }
      }
    } finally {
      previews.current.forEach((uri) => URL.revokeObjectURL(uri));
      previews.current = [];
      running.current = false;
      setBatch(null);
    }
    if (!cancelled.current) latest.current.onFinished?.(openId);
  }, []);

  const cancel = useCallback(() => {
    cancelled.current = true;
  }, []);

  const clear = useCallback(() => {
    setSkipped(0);
    setErrors([]);
  }, []);

  return { batch, skipped, errors, start, cancel, clear };
}
