import { POLICY_VERSION } from '@/lib/policy';

import en from './en';
import fr from './fr';
import type { LegalDocument, LegalPage } from './types';

export { LEGAL_PAGES, isLegalPage, type LegalDocument, type LegalPage } from './types';

/**
 * The legal texts of each interface language. The record types make a missing page a compile
 * error and `__tests__/legal-test.ts` makes a missing language a test failure.
 */
export const LEGAL_TEXTS: Record<'en' | 'fr', Record<LegalPage, LegalDocument>> = { en, fr };

/** The version of every legal text: the one the sign-up consent record stores. */
export const LEGAL_VERSION = POLICY_VERSION;

/** ISO date the texts were last changed (the version is that date). */
export const LEGAL_UPDATED = POLICY_VERSION;

/** The texts are drafts until the captain approves them; flip this when he does. */
export const LEGAL_DRAFT = true;
