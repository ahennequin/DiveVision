import { act, fireEvent, render, screen } from '@testing-library/react-native';

import AccountScreen from '@/app/(app)/account';
import SignInScreen from '@/app/sign-in';
import { LanguagePicker } from '@/components/LanguagePicker';
import i18n, { setLanguage } from '@/i18n';

jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  useSession: () => ({ session: { user: { email: 'diver@example.com' } }, loading: false }),
}));
jest.mock('@/lib/api', () => ({ getApi: () => ({}) }));

/** A fresh copy of the i18n module, as on a cold start with this device language and storage. */
function coldStart(deviceLanguages: string[], stored?: string) {
  localStorage.clear();
  if (stored) localStorage.setItem('divevision.language', stored);
  let loaded!: typeof import('@/i18n');
  jest.isolateModules(() => {
    jest.doMock('expo-localization', () => ({
      getLocales: () => deviceLanguages.map((languageCode) => ({ languageCode })),
    }));
    loaded = require('@/i18n');
  });
  return loaded;
}

afterEach(async () => {
  localStorage.clear();
  await act(() => setLanguage('en'));
  localStorage.clear();
});

describe('first visit', () => {
  it('follows a French device', () => {
    expect(coldStart(['fr']).default.language).toBe('fr');
  });

  it('uses English for a device language we do not offer', () => {
    expect(coldStart(['de']).default.language).toBe('en');
  });

  it('takes the first device language we offer', () => {
    expect(coldStart(['de', 'fr', 'en']).default.language).toBe('fr');
  });
});

describe('remembered choice', () => {
  it('overrides the device language', () => {
    expect(coldStart(['fr'], 'en').default.language).toBe('en');
    expect(coldStart(['en'], 'fr').default.language).toBe('fr');
  });

  it('ignores a stored language we no longer offer', () => {
    expect(coldStart(['fr'], 'xx').default.language).toBe('fr');
  });

  it('is written when the User picks a language', async () => {
    const { setLanguage: choose } = coldStart(['en']);
    await choose('fr');
    expect(localStorage.getItem('divevision.language')).toBe('fr');
    expect(coldStart(['en'], localStorage.getItem('divevision.language') ?? undefined).default.language)
      .toBe('fr');
  });
});

describe('language picker', () => {
  it('shows the current flag, lists every language, and switches the screen without reload', async () => {
    await render(<SignInScreen />);
    expect(screen.getByText('Enhance your underwater photos.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Language: English. Change language' }));
    expect(screen.getByRole('menuitem', { name: 'English' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Français' }));

    expect(screen.getByText('Améliorez vos photos sous-marines.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeOnTheScreen();
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(localStorage.getItem('divevision.language')).toBe('fr');
  });

  it('is on the Account screen too', async () => {
    await render(<AccountScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Language: English. Change language' }));
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Français' }));
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeOnTheScreen();
    expect(screen.getByText('Langue')).toBeOnTheScreen();
  });

  it('marks the current language as selected', async () => {
    await render(<LanguagePicker />);
    await fireEvent.press(screen.getByRole('button'));
    expect(screen.getByRole('menuitem', { name: 'English', selected: true })).toBeOnTheScreen();
    expect(screen.getByRole('menuitem', { name: 'Français', selected: false })).toBeOnTheScreen();
  });
});

describe('dates', () => {
  it('use the chosen language locale', async () => {
    const { useLocale } = require('@/i18n/useLanguage') as typeof import('@/i18n/useLanguage');
    let format!: (value: string) => string;
    function Probe() {
      format = useLocale().formatDateTime;
      return null;
    }
    await render(<Probe />);
    const iso = '2026-03-04T15:30:00Z';
    expect(format(iso)).toBe(new Date(iso).toLocaleString('en-GB'));
    await act(() => setLanguage('fr'));
    expect(format(iso)).toBe(new Date(iso).toLocaleString('fr-FR'));
    expect(format(iso)).not.toBe(new Date(iso).toLocaleString('en-GB'));
    expect(i18n.language).toBe('fr');
  });
});
