import type { ImagePickerAsset } from 'expo-image-picker';

import { PickPhotoError, assetFromFile, toResults, toUpload } from '@/lib/pickPhoto';

const asset = (overrides: Partial<ImagePickerAsset>): ImagePickerAsset => ({
  uri: 'file:///photos/reef.jpg',
  width: 4000,
  height: 3000,
  fileName: 'reef.jpg',
  mimeType: 'image/jpeg',
  fileSize: 1024,
  ...overrides,
});

it('uploads a native photo by its URI', () => {
  expect(toUpload(asset({}))).toEqual({
    file: { uri: 'file:///photos/reef.jpg', name: 'reef.jpg', type: 'image/jpeg' },
    name: 'reef.jpg',
  });
});

it('names an unnamed photo after its type', () => {
  expect(toUpload(asset({ fileName: null, mimeType: 'image/png' })).name).toBe('photo.png');
});

it('rejects formats the API refuses', () => {
  expect(() => toUpload(asset({ mimeType: 'image/heic' }))).toThrow(
    'errors.pick.unsupportedFormat',
  );
});

it('accepts photos up to the API upload limit of 25 MiB', () => {
  expect(toUpload(asset({ fileSize: 25 * 1024 * 1024 })).name).toBe('reef.jpg');
});

it('rejects photos over the API upload limit of 25 MiB', () => {
  expect(() => toUpload(asset({ fileSize: 25 * 1024 * 1024 + 1 }))).toThrow(
    'errors.pick.tooLarge',
  );
});

it('validates each picked file on its own', () => {
  const results = toResults([
    asset({ fileName: 'a.jpg' }),
    asset({ mimeType: 'image/heic' }),
    asset({ fileSize: 25 * 1024 * 1024 + 1 }),
    asset({ fileName: 'd.jpg' }),
  ]);
  expect(results.map((r) => ('photo' in r ? r.photo.name : r.error.i18nKey))).toEqual([
    'a.jpg',
    'errors.pick.unsupportedFormat',
    'errors.pick.tooLarge',
    'd.jpg',
  ]);
  expect('error' in results[1] && results[1].error).toBeInstanceOf(PickPhotoError);
});

it('turns a dropped file into an asset the same checks apply to', () => {
  const file = new File(['x'], 'reef.png', { type: 'image/png' });
  const asset = assetFromFile(file);
  expect(asset).toMatchObject({ fileName: 'reef.png', mimeType: 'image/png', fileSize: 1, file });
  const gif = assetFromFile(new File(['x'], 'a.gif', { type: 'image/gif' }));
  expect(() => toUpload(gif)).toThrow('errors.pick.unsupportedFormat');
});
