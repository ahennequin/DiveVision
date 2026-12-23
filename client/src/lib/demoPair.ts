import { Image } from 'react-native';

/**
 * The demo before/after pair (empty gallery, later the sign-in welcome panel). One asset
 * location: replace `assets/demo/before.jpg` and `after.jpg` to change it.
 */
const resolve = (asset: number): string => Image.resolveAssetSource(asset).uri;

export const demoPair = {
  before: resolve(require('../../assets/demo/before.jpg')),
  after: resolve(require('../../assets/demo/after.jpg')),
};
