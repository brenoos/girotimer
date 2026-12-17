import { describe, expect, it, vi } from 'vitest';

import { keepTrying } from './keepTrying';

/** Fails as many times as asked, then works. */
function failing(times: number) {
  let calls = 0;
  return vi.fn(async () => {
    calls += 1;
    if (calls <= times) throw new Error(`failure ${calls}`);
    return 'open';
  });
}

function pauses() {
  const taken: number[] = [];
  const pause = async (ms: number) => {
    taken.push(ms);
  };
  return { taken, pause };
}

describe('keepTrying', () => {
  it('runs once, without a pause, when it works', async () => {
    const operation = failing(0);
    const { taken, pause } = pauses();
    expect(await keepTrying(operation, [100, 200], pause)).toBe('open');
    expect(operation).toHaveBeenCalledTimes(1);
    expect(taken).toEqual([]);
  });

  it('pauses in order between failures, and stops once it works', async () => {
    const operation = failing(2);
    const { taken, pause } = pauses();
    expect(await keepTrying(operation, [100, 200, 400], pause)).toBe('open');
    expect(operation).toHaveBeenCalledTimes(3);
    expect(taken).toEqual([100, 200]);
  });

  it('tries one last time after the last pause', async () => {
    const operation = failing(2);
    const { taken, pause } = pauses();
    expect(await keepTrying(operation, [100, 200], pause)).toBe('open');
    expect(taken).toEqual([100, 200]);
  });

  it('fails with the last failure when none works', async () => {
    const operation = failing(10);
    const { taken, pause } = pauses();
    await expect(keepTrying(operation, [100, 200], pause)).rejects.toThrow('failure 3');
    expect(taken).toEqual([100, 200]);
  });

  it('tries once when there is no pause to take', async () => {
    const operation = failing(1);
    await expect(keepTrying(operation, [])).rejects.toThrow('failure 1');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('really waits', async () => {
    vi.useFakeTimers();
    try {
      const operation = failing(1);
      const result = keepTrying(operation, [100]);
      await vi.advanceTimersByTimeAsync(99);
      expect(operation).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await result).toBe('open');
    } finally {
      vi.useRealTimers();
    }
  });
});
