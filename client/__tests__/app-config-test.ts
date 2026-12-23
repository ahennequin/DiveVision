import appJson from '../app.json';

const { expo } = appJson;
/** Jest resolves an image like Metro does, so a missing file throws. */
const exists = (p: string) => {
  try {
    require(`../${p.replace('./', '')}`);
    return true;
  } catch {
    return false;
  }
};

describe('app.json', () => {
  it('follows the device look', () => {
    expect(expo.userInterfaceStyle).toBe('automatic');
  });

  it('points at icon, adaptive icon, splash and favicon files that exist', () => {
    const splash = expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as
      | [string, { image: string; dark: { image: string } }]
      | undefined;
    const paths = [
      expo.icon,
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.backgroundImage,
      expo.android.adaptiveIcon.monochromeImage,
      expo.web.favicon,
      splash?.[1].image,
      splash?.[1].dark.image,
    ];
    for (const p of paths) {
      expect(p).toBeTruthy();
      expect([p, exists(p as string)]).toEqual([p, true]);
    }
  });
});
