/** A paragraph (a string) or a bulleted list (an array of strings). */
export type LegalBlock = string | string[];

export type LegalSection = { heading: string; blocks: LegalBlock[] };

/** One legal text in one language. */
export type LegalDocument = {
  title: string;
  /** Opening paragraph under the title. */
  intro: string;
  sections: LegalSection[];
};

/** The four pages, in the order the footer and the Account screen list them. */
export const LEGAL_PAGES = ['privacy', 'terms', 'notice', 'credits'] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

export function isLegalPage(value: unknown): value is LegalPage {
  return LEGAL_PAGES.some((page) => page === value);
}
