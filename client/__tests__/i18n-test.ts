import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

import { LANGUAGES } from '@/i18n/languages';

const SRC = join(__dirname, '..', 'src');

/** Every leaf of a nested resource as `a.b.c` → text. */
function flatten(node: object, prefix = ''): Record<string, string> {
  return Object.entries(node).reduce<Record<string, string>>((out, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...out, [path]: value } : { ...out, ...flatten(value, path) };
  }, {});
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') && dir.indexOf('test-utils') < 0 ? [path] : [];
  });
}

// The resource files and the language list are where text legitimately lives.
const FILES = sourceFiles(SRC).filter((f) => !/[\\/]src[\\/]i18n[\\/](en|fr|languages)\.ts$/.test(f));
const read = (file: string) => readFileSync(file, 'utf8');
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

describe('translation keys used in src', () => {
  const keys = FILES.flatMap((file) =>
    [...read(file).matchAll(/['"`]((?:errors|status|common|language|config|signIn|gallery|photo|beforeAfter|account)\.[\w.${}]+)['"`]/g)].map(
      (m) => [relative(SRC, file), m[1]] as const,
    ),
  );

  it('finds some', () => {
    expect(keys.length).toBeGreaterThan(20);
  });

  it('all exist in every language', () => {
    for (const [file, key] of keys) {
      if (key.includes('${')) {
        // A dynamic key such as `status.${status}`: its group must exist.
        const prefix = key.slice(0, key.indexOf('${'));
        expect([file, key, Object.keys(english).some((k) => k.startsWith(prefix))]).toEqual([
          file,
          key,
          true,
        ]);
        continue;
      }
      for (const code of Object.keys(resources)) {
        expect([file, key, code, key in resources[code]]).toEqual([file, key, code, true]);
      }
    }
  });
});

describe('no hard-coded interface text in src', () => {
  // User-facing text sits in JSX text or in these props/options; both must go through `t()`.
  // (Thrown `Error` messages are never shown: `describeError` maps every error to client text.)
  const TEXT_PROPS = 'label|accessibilityLabel|accessibilityHint|placeholder|title|prompt|confirmLabel|alt';
  const patterns: [string, RegExp][] = [
    ['JSX text', />\s*[A-Za-z][^<>{}=;]*<\//g],
    ['text prop', new RegExp(`\\b(?:${TEXT_PROPS})=["'][^"']*[A-Za-z]`, 'g')],
    ['option title', /\btitle:\s*['"`]/g],
  ];

  it.each(FILES.map((f) => [relative(SRC, f), f]))('%s', (_name, file) => {
    // Types, comments and imports can contain `>` and words; strip them before scanning.
    const code = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/^import .*$/gm, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    const found = patterns.flatMap(([kind, re]) =>
      [...code.matchAll(re)].map((m) => `${kind}: ${m[0].trim()}`),
    );
    expect(found).toEqual([]);
  });
});
