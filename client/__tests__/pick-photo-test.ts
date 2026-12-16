import type { ImagePickerAsset } from 'expo-image-picker';

import { toUpload } from '@/lib/pickPhoto';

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
    'Only JPEG and PNG photos are supported.',
  );
});

it('accepts photos up to the API upload limit of 25 MiB', () => {
  expect(toUpload(asset({ fileSize: 25 * 1024 * 1024 })).name).toBe('reef.jpg');
});

it('rejects photos over the API upload limit of 25 MiB', () => {
  expect(() => toUpload(asset({ fileSize: 25 * 1024 * 1024 + 1 }))).toThrow(
    'This photo is larger than 25 MB.',
  );
});
