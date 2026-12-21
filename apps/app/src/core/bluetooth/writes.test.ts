import { describe, expect, it } from 'vitest';

import { writesOf } from './writes';

const bytes = (length: number) => Array.from({ length }, (_, index) => index);

describe('writesOf', () => {
  it('leaves a packet whole where writes are long', () => {
    expect(writesOf(bytes(32), undefined, 16)).toEqual([bytes(32)]);
  });

  it('leaves a packet that fits whole', () => {
    expect(writesOf(bytes(20), 20, 16)).toEqual([bytes(20)]);
  });

  it('takes a longer one apart at the pieces of the device', () => {
    expect(writesOf(bytes(32), 20, 16)).toEqual([bytes(32).slice(0, 16), bytes(32).slice(16)]);
  });

  it('fills each write when the device has no pieces', () => {
    expect(writesOf(bytes(45), 20).map(({ length }) => length)).toEqual([20, 20, 5]);
  });

  it('never writes more than the link carries', () => {
    expect(writesOf(bytes(64), 20, 32).map(({ length }) => length)).toEqual([20, 20, 20, 4]);
  });
});
