import { photoFilename } from '@/lib/photoFilename';
import { makePhoto } from '@/test-utils/fakeSupabase';

const photo = makePhoto({ created_at: '2026-12-20T14:32:09Z' });

it('names the Enhanced Image after the upload time, as a JPEG', () => {
  expect(photoFilename(photo, 'enhanced')).toBe('divevision-2026-12-20-1432-enhanced.jpg');
});

it('keeps the Original’s own extension', () => {
  expect(photoFilename({ ...photo, original_path: 'u/p.PNG' }, 'original')).toBe(
    'divevision-2026-12-20-1432-original.png',
  );
});
