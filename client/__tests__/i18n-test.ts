import { LANGUAGES } from '@/i18n/languages';

/** Every leaf of a nested resource as `a.b.c` → text. */
function flatten(node: object, prefix = ''): Record<string, string> {
  return Object.entries(node).reduce<Record<string, string>>((out, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...out, [path]: value } : { ...out, ...flatten(value, path) };
  }, {});
}

const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();

const resources = Object.fromEntries(LANGUAGES.map((l) => [l.code, flatten(l.translation)]));
const english = resources.en;

describe.each(LANGUAGES.map((l) => l.code))('%s resources', (code) => {
  it('has exactly the keys of English, none empty', () => {
    expect(Object.keys(resources[code]).sort()).toEqual(Object.keys(english).sort());
    for (const [key, text] of Object.entries(resources[code])) {
      expect([key, text.trim() === '']).toEqual([key, false]);
    }
  });

  it('keeps the same {{placeholders}} as English', () => {
    for (const [key, text] of Object.entries(resources[code])) {
      expect([key, placeholders(text)]).toEqual([key, placeholders(english[key])]);
    }
  });
});

describe('languages', () => {
  it('have unique codes and a flag, name and date locale each', () => {
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(LANGUAGES.length);
    for (const language of LANGUAGES) {
      expect(language.flag).not.toBe('');
      expect(language.name).not.toBe('');
      expect(Intl.DateTimeFormat.supportedLocalesOf(language.dateLocale)).toHaveLength(1);
    }
  });
});
