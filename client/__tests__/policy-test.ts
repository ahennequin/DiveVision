import { signUp } from '@/lib/auth';
import { CONSENT_AT_KEY, CONSENT_VERSION_KEY, MIN_PASSWORD_LENGTH } from '@/lib/policy';
import { getSupabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

// Jest runs from `client/`; the project has no Node typings, so `fs` is typed by hand.
const { readFileSync } = require('fs') as {
  readFileSync: (path: string, encoding: 'utf8') => string;
};

it('hints at the minimum length Supabase enforces', () => {
  const config = readFileSync('../supabase/config.toml', 'utf8');
  let table = '';
  const auth: Record<string, string> = {};
  for (const raw of config.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header) table = header[1].trim();
    else if (table === 'auth' && line.includes('=')) {
      const [key, ...value] = line.split('=');
      auth[key.trim()] = value.join('=').trim();
    }
  }
  expect(Number(auth.minimum_password_length)).toBe(MIN_PASSWORD_LENGTH);
});

it('stores the consent in the auth metadata at sign-up', async () => {
  const supabaseSignUp = jest.fn().mockResolvedValue({ data: { session: null }, error: null });
  jest.mocked(getSupabase).mockReturnValue({ auth: { signUp: supabaseSignUp } } as never);
  await expect(
    signUp('a@b.c', 'secret1', { version: '2026-12-23', acceptedAt: '2026-12-23T10:30:00.000Z' }),
  ).resolves.toBe('confirm-email');
  expect(supabaseSignUp).toHaveBeenCalledWith({
    email: 'a@b.c',
    password: 'secret1',
    options: {
      data: { [CONSENT_VERSION_KEY]: '2026-12-23', [CONSENT_AT_KEY]: '2026-12-23T10:30:00.000Z' },
    },
  });
});
