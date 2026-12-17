import { expect, it } from 'vitest';

import { readConfiguration } from './configuration';

// Made up, in pieces so it doesn't look like a key.
const body = 'a1B2c3D4e5F6';
const publicKey = ['sb', 'publishable', body].join('_');
const url = 'https://abcdefgh.supabase.co';

it('takes an address and a public key', () => {
  expect(readConfiguration(url, publicKey)).toEqual({ url, key: publicKey });
  expect(readConfiguration(`${url}/`, publicKey)?.url).toBe(url);
  expect(readConfiguration('http://127.0.0.1:54321', publicKey)).not.toBeNull();
});

it.each([
  ['nothing', undefined, undefined],
  ['no key', url, undefined],
  ['an empty key', url, ''],
  ['no address', undefined, publicKey],
  ['a secret key', url, ['sb', 'secret', body].join('_')],
  ['a signed token', url, ['eyJ' + body, 'eyJ' + body, body].join('.')],
  ['some other text', url, body],
  ['a key with something after it', url, `${publicKey} ${body}`],
  ['an address without encryption', 'http://abcdefgh.supabase.co', publicKey],
  ['an address with a password', `https://user:${body}@abcdefgh.supabase.co`, publicKey],
  ['a local address in disguise', 'http://localhost.example.com', publicKey],
])('has no accounts with %s', (_, address, key) => {
  expect(readConfiguration(address, key)).toBeNull();
});
