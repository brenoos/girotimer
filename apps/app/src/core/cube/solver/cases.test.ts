import { describe, expect, it } from 'vitest';

import { CASES, recognizeOll, recognizePair, recognizePll, SLOTS } from '../cases';
import { FACES } from '../state';
import { cubesOf } from './training';
import { seeded } from './testing';

const STEPS = { f2l: 'pair', oll: 'orientation', pll: 'permutation' } as const;

/** Both halves of the training have their own idea of a case: they must agree. */
describe('a cube to train a case', () => {
  for (const { kind, name, algorithm } of CASES) {
    it(`of ${name} is recognized as it`, () => {
      const random = seeded(name.length * 31 + name.charCodeAt(name.length - 1));
      for (const cross of FACES) {
        const draw = cubesOf({ step: STEPS[kind], cross, algorithm }, random);
        for (let count = 0; count < 8; count++) {
          const facelets = draw()!;
          const recognized =
            kind === 'oll'
              ? [recognizeOll(facelets, cross)]
              : kind === 'pll'
                ? [recognizePll(facelets, cross)]
                : SLOTS.map((slot) => recognizePair(facelets, cross, slot));
          expect(recognized).toContain(name);
        }
      }
    });
  }
});
