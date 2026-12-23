import { act, render, screen } from '@testing-library/react-native';

import LegalCreditsScreen from '@/app/legal/credits';
import LegalNoticeScreen from '@/app/legal/notice';
import LegalPrivacyScreen from '@/app/legal/privacy';
import LegalTermsScreen from '@/app/legal/terms';
import SignInScreen from '@/app/sign-in';
import SignUpScreen from '@/app/sign-up';
import { setLanguage } from '@/i18n';
import { LANGUAGES } from '@/i18n/languages';
import { LEGAL_DRAFT, LEGAL_PAGES, LEGAL_TEXTS, LEGAL_VERSION, type LegalDocument } from '@/legal';
import { useSession } from '@/lib/auth';
import { POLICY_VERSION } from '@/lib/policy';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  useSession: jest.fn(() => ({ session: null, loading: false })),
}));

const SCREENS = {
  privacy: LegalPrivacyScreen,
  terms: LegalTermsScreen,
  notice: LegalNoticeScreen,
  credits: LegalCreditsScreen,
};
const CODES = LANGUAGES.map((l) => l.code);

/** Every string of a document, headings and list items included. */
function allText(doc: LegalDocument): string[] {
  return [doc.title, doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...s.blocks.flat()])];
}

afterEach(() => act(() => setLanguage('en')));

describe('the legal texts', () => {
  it.each(CODES)('exist for every page in %s, none empty', (code) => {
    const texts = (LEGAL_TEXTS as Record<string, Record<string, LegalDocument> | undefined>)[code];
    expect(texts).toBeDefined();
    for (const page of LEGAL_PAGES) {
      const doc = texts?.[page];
      expect([page, doc]).not.toEqual([page, undefined]);
      expect(doc!.sections.length).toBeGreaterThan(0);
      for (const text of allText(doc!)) expect([page, text.trim() === '']).toEqual([page, false]);
    }
  });

  it('have the same sections in every language', () => {
    for (const page of LEGAL_PAGES) {
      const counts = CODES.map((code) =>
        LEGAL_TEXTS[code][page].sections.map((s) => s.blocks.length),
      );
      for (const c of counts) expect([page, c]).toEqual([page, counts[0]]);
    }
  });

  it('carry the version the sign-up consent records, and are marked draft', () => {
    expect(LEGAL_VERSION).toBe(POLICY_VERSION);
    expect(LEGAL_DRAFT).toBe(true);
  });

  it('never say "we" (English) or "nous" (French), and French uses vous', () => {
    const english = LEGAL_PAGES.flatMap((p) => allText(LEGAL_TEXTS.en[p])).join('\n');
    const french = LEGAL_PAGES.flatMap((p) => allText(LEGAL_TEXTS.fr[p])).join('\n');
    expect(english).not.toMatch(/\b(we|our|ours|ourselves)\b/i);
    expect(french).not.toMatch(/\b(nous|notre|nos)\b/i);
    expect(french).not.toMatch(/(?<![\p{L}])(tu|ton|ta|tes|toi)(?![\p{L}])/iu);
    expect(french).toMatch(/\bvous\b/i);
  });

  it.each(CODES)('name the contact in %s and state no price', (code) => {
    const joined = LEGAL_PAGES.flatMap((p) => allText(LEGAL_TEXTS[code][p])).join('\n');
    expect(joined).toContain('Alexandre Hennequin');
    expect(joined).toContain('divevision@alexandrehennequin.com');
    expect(joined).not.toMatch(
      /[€$£]|\b(price|pricing|premium|subscription|prix|tarif|abonnement|payant)\b/i,
    );
  });

  it.each(CODES)(
    'privacy policy names Sentry (EU), the report switch and capture data in %s',
    (code) => {
      const policy = allText(LEGAL_TEXTS[code].privacy).join('\n');
      expect(policy).toMatch(/Sentry/);
      expect(policy).toMatch(/\bUE\b|\bEU\b/);
      expect(policy).toMatch(
        /Send anonymous error reports|Envoyer des rapports d’erreurs anonymes/,
      );
      expect(policy).toMatch(/GPS/);
      expect(policy).toMatch(/capture date|date et lieu de prise de vue/i);
      expect(policy).toMatch(/CNIL/);
    },
  );
});

describe.each(CODES)('the legal routes in %s, signed out', (code) => {
  beforeEach(() => act(() => setLanguage(code)));

  it.each(LEGAL_PAGES)('render /legal/%s with its title, tag, version and links', async (page) => {
    const Screen = SCREENS[page];
    const doc = LEGAL_TEXTS[code][page];
    await render(<Screen />);
    expect(screen.getByRole('header', { name: doc.title })).toBeOnTheScreen();
    expect(screen.getByText(doc.sections[0].heading)).toBeOnTheScreen();
    expect(screen.getByTestId('legal-draft')).toBeOnTheScreen();
    expect(screen.getByText(new RegExp(`${LEGAL_VERSION}`))).toBeOnTheScreen();
    // The last-updated date always carries its year, even in the current one.
    expect(screen.getByText(new RegExp(`${LEGAL_VERSION}.*${LEGAL_VERSION.slice(0, 4)}$`))).toBeOnTheScreen();
    // The shared footer links to all four pages.
    for (const p of LEGAL_PAGES) expect(screen.getByTestId(`link:/legal/${p}`)).toBeOnTheScreen();
  });
});

describe('the legal page header', () => {
  // Signed out, `/` is guarded and in-app navigation to it is ignored, so the name must lead to sign-in.
  it('leads a signed-out visitor to sign-in', async () => {
    await render(<LegalPrivacyScreen />);
    expect(screen.getByTestId('link:/sign-in')).toBeOnTheScreen();
    expect(screen.queryByTestId('link:/')).toBeNull();
  });

  it('leads a signed-in User to the gallery', async () => {
    jest.mocked(useSession).mockReturnValueOnce({ session: { user: { id: 'u' } } as never, loading: false });
    await render(<LegalPrivacyScreen />);
    expect(screen.getByTestId('link:/')).toBeOnTheScreen();
    expect(screen.queryByTestId('link:/sign-in')).toBeNull();
  });
});

describe('links to the legal pages', () => {
  it('sit in the sign-in footer', async () => {
    await render(<SignInScreen />);
    for (const p of LEGAL_PAGES) expect(screen.getByTestId(`link:/legal/${p}`)).toBeOnTheScreen();
  });

  it('sit in the sign-up footer and next to the consent box', async () => {
    await render(<SignUpScreen />);
    // Terms and privacy: once beside the checkbox, once in the footer.
    expect(screen.getAllByTestId('link:/legal/terms')).toHaveLength(2);
    expect(screen.getAllByTestId('link:/legal/privacy')).toHaveLength(2);
    expect(screen.getByTestId('link:/legal/notice')).toBeOnTheScreen();
    expect(screen.getByTestId('link:/legal/credits')).toBeOnTheScreen();
  });
});
