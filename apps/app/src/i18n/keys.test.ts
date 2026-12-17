import { describe, expect, it } from 'vitest';

import enUS from './en-US.json';
import ptBR from './pt-BR.json';

function keys(tree: object, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    value && typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

/** Portuguese's own zeros (see below): English counts 0 as `_other` already. */
const isZero = (key: string) => key.endsWith('_zero');

describe('translations', () => {
  it('pt-BR has exactly the same keys as en-US, besides its zeros', () => {
    expect(
      keys(ptBR)
        .filter((key) => !isZero(key))
        .sort(),
    ).toEqual(keys(enUS).sort());
  });

  // The plural rules count 0 as one in Portuguese: without `_zero`, a count of
  // nothing reads "0 solve", "Sincronizado há 0 minuto".
  it('every plural in pt-BR says its zero', () => {
    const portuguese = keys(ptBR);
    const missing = portuguese
      .filter((key) => key.endsWith('_one'))
      .map((key) => key.replace(/_one$/, '_zero'))
      .filter((key) => !portuguese.includes(key));
    expect(missing).toEqual([]);
  });

  it('en-US has no zeros of its own', () => {
    expect(keys(enUS).filter(isZero)).toEqual([]);
  });
});
