import { act, render } from '@testing-library/react-native';

import i18n, { setLanguage } from '@/i18n';

/*
 * Dates follow the chosen language. The expected shapes are the published CLDR formats for each
 * locale (en-US month first with AM/PM, fr-CA year first, en-GB day first with a comma, fr-FR day
 * first without), not a re-run of the code's own `toLocaleString` call.
 */

afterEach(async () => {
  await act(() => setLanguage('en'));
  localStorage.clear();
});

describe('dates', () => {
  // 24 March at noon UTC is the 24th in every common time zone; day 24 cannot be a month.
  const iso = '2026-03-24T12:00:00Z';

  async function formatIn(language: 'en' | 'fr', device: { languageCode: string; languageTag: string }) {
    jest.spyOn(require('expo-localization'), 'getLocales').mockReturnValue([device]);
    await act(() => setLanguage(language));
    const { useLocale } = require('@/i18n/useLanguage') as typeof import('@/i18n/useLanguage');
    let format!: (value: string) => string;
    function Probe() {
      format = useLocale().formatDateTime;
      return null;
    }
    await render(<Probe />);
    return format(iso);
  }

  afterEach(() => jest.restoreAllMocks());

  it("use the device's own region when it speaks the chosen language", async () => {
    // US English: month first and a 12-hour clock; Canadian French: year-month-day.
    expect(await formatIn('en', { languageCode: 'en', languageTag: 'en-US' })).toMatch(
      /^3\/24\/2026, .*[AP]M$/,
    );
    expect(await formatIn('fr', { languageCode: 'fr', languageTag: 'fr-CA' })).toMatch(/^2026-03-24/);
  });

  it("fall back to the language's own locale when the device speaks another", async () => {
    // British English: day first, a comma, 24-hour clock; French: day first, no comma.
    const english = await formatIn('en', { languageCode: 'fr', languageTag: 'fr-CA' });
    expect(english).toMatch(/^24\/03\/2026, \d{2}:\d{2}:\d{2}$/);
    expect(await formatIn('fr', { languageCode: 'en', languageTag: 'en-US' })).toMatch(
      /^24\/03\/2026 \d{2}:\d{2}:\d{2}$/,
    );
  });

  it('follow a language switch without reload', async () => {
    jest.spyOn(require('expo-localization'), 'getLocales').mockReturnValue([
      { languageCode: 'en', languageTag: 'en-US' },
    ]);
    const { useLocale } = require('@/i18n/useLanguage') as typeof import('@/i18n/useLanguage');
    let format!: (value: string) => string;
    function Probe() {
      format = useLocale().formatDateTime;
      return null;
    }
    await render(<Probe />);
    expect(format(iso)).toMatch(/^3\/24\/2026/);
    await act(() => setLanguage('fr'));
    expect(format(iso)).toMatch(/^24\/03\/2026 /);
    expect(i18n.language).toBe('fr');
  });
});
