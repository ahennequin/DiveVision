import { Asset } from 'expo-asset';

/**
 * The demo before/after pair (empty gallery, later the sign-in welcome panel). One asset
 * location: replace `assets/demo/before.jpg` and `after.jpg` to change it.
 * (`Asset` rather than `Image.resolveAssetSource`, which react-native-web does not have.)
 */
const resolve = (asset: number): string => Asset.fromModule(asset).uri;

export const demoPair = {
  before: resolve(require('../../assets/demo/before.jpg')),
  after: resolve(require('../../assets/demo/after.jpg')),
};
