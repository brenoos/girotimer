import { expect, it } from 'vitest';

import { initialOf } from './initial';

it('is the first letter or number of the email, in upper case', () => {
  expect(initialOf('giro@example.com')).toBe('G');
  expect(initialOf('9giro@example.com')).toBe('9');
  expect(initialOf('élise@example.com')).toBe('É');
  expect(initialOf('  _.giro@example.com')).toBe('G');
});

it('is nothing without one', () => {
  expect(initialOf('')).toBeNull();
  expect(initialOf('_.+@-.')).toBeNull();
});
