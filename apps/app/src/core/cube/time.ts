/**
 * A turn as it arrived: when the cube says it was made, by its own clock (null
 * when that was lost), and when it got here, by this device's clock.
 */
export type HeardMove = { cubeMs: number | null; heardAt: number };

/** How many milliseconds here one of the cube's is, at the least and at the most. */
const SLOWEST = 0.95;
const FASTEST = 1.05;
/** What is expected of a cube's clock before hearing from it: 1.5% off, more or less. */
const USUAL_SKEW = 0.015;
/** With fewer turns, or a shorter solve, the two clocks can't be told apart. */
const FEWEST_POINTS = 8;
const SHORTEST_SPAN = 2000;
/** How much later than the first turn the last one may arrive, with nothing wrong. */
const PLAUSIBLE_DELAY = 250;
/** No wait is known better than this, in ms: it keeps widths of nothing from counting as certain. */
const FINEST = 4;
/** How many rates are weighed, and how many turns they are weighed with. */
const RATES = 240;
const MOST_POINTS = 400;

/**
 * Some cubes can't count a long pause (GAN's generation 2, over 65 s): the turn
 * after it comes without its time, and their clock goes on as if there had been
 * none. A turn never takes this much longer to arrive than another.
 */
const UNCOUNTED_PAUSE = 10_000;

/** The same turns, with the pauses that the cube's clock left out put back in it. */
function withPauses(moves: readonly HeardMove[]): HeardMove[] {
  let missing = 0;
  let last: { cubeMs: number; heardAt: number } | null = null;
  let afterUnknown = false;
  return moves.map(({ cubeMs, heardAt }) => {
    if (cubeMs === null) {
      afterUnknown = true;
      return { cubeMs, heardAt };
    }
    if (last !== null && afterUnknown) {
      const pause = heardAt - last.heardAt - (cubeMs - last.cubeMs);
      if (pause > UNCOUNTED_PAUSE) missing += pause;
    }
    last = { cubeMs, heardAt };
    afterUnknown = false;
    return { cubeMs: cubeMs + missing, heardAt };
  });
}

type Point = { cube: number; heard: number };

/**
 * The turns whose clock can be used: the longest run of them, in order, in which
 * it never goes back. A wrong reading would otherwise spoil all that come after.
 */
function usable(moves: readonly HeardMove[]): number[] {
  const tails: number[] = [];
  const before: (number | undefined)[] = [];
  moves.forEach(({ cubeMs, heardAt }, index) => {
    if (cubeMs === null || !Number.isFinite(cubeMs) || !Number.isFinite(heardAt)) return;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (moves[tails[middle]!]!.cubeMs! <= cubeMs) low = middle + 1;
      else high = middle;
    }
    before[index] = tails[low - 1];
    tails[low] = index;
  });
  const chosen: number[] = [];
  for (let index = tails[tails.length - 1]; index !== undefined; index = before[index]) {
    chosen.unshift(index);
  }
  return chosen;
}

/**
 * The rate by the turns that arrived soonest: the line under all the points that
 * passes closest to them, an edge of their lower hull.
 */
function floorRate(points: readonly Point[]): number {
  const hull: Point[] = [];
  for (const point of points) {
    for (;;) {
      const last = hull[hull.length - 1];
      const previous = hull[hull.length - 2];
      if (last === undefined || previous === undefined) break;
      const rise = (last.heard - previous.heard) * (point.cube - previous.cube);
      if (rise < (point.heard - previous.heard) * (last.cube - previous.cube)) break;
      hull.pop();
    }
    const last = hull[hull.length - 1];
    if (last === undefined || last.cube < point.cube) hull.push(point);
    else if (point.heard < last.heard) hull[hull.length - 1] = point;
  }
  const middle = points.reduce((sum, { cube }) => sum + cube, 0) / points.length;
  for (let index = 1; index < hull.length; index++) {
    const from = hull[index - 1]!;
    const to = hull[index]!;
    if (to.cube >= middle || index === hull.length - 1) {
      return (to.heard - from.heard) / (to.cube - from.cube);
    }
  }
  return 1;
}

const ascending = (first: number, second: number) => first - second;

/**
 * How unlikely these waits are (minus the logarithm of their likelihood), taking
 * most as anything between the shortest and some width, all the same, and the
 * rest as late: past the width, the later the rarer. The width is the one that
 * explains them best, with at least half of the turns in it.
 */
function unlikeliness(waits: readonly number[]): number {
  const count = waits.length;
  let best = Infinity;
  let lateSum = 0;
  for (let inside = count; inside >= count / 2; inside--) {
    const edge = waits[inside - 1]!;
    const late = count - inside;
    let value = inside * Math.log(Math.max(FINEST, edge - waits[0]!) / (inside / count));
    if (late > 0) {
      const mean = Math.max(FINEST, lateSum / late - edge);
      value += late * (Math.log(mean / (late / count)) + 1) + 2;
    }
    best = Math.min(best, value);
    lateSum += edge;
  }
  return best;
}

/** How many of this device's milliseconds one of the cube's is; null when that makes no sense. */
function rateOf(points: readonly Point[]): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return null;
  const span = last.cube - first.cube;
  if (points.length < FEWEST_POINTS || span < SHORTEST_SPAN) {
    const difference = Math.abs(last.heard - first.heard - span);
    return difference <= PLAUSIBLE_DELAY + span * (FASTEST - 1) ? 1 : null;
  }

  const step = Math.max(1, points.length / MOST_POINTS);
  const sample = Array.from(
    { length: Math.floor(points.length / step) },
    (_, index) => points[Math.floor(index * step)]!,
  );
  const floor = floorRate(sample);
  if (floor < SLOWEST || floor > FASTEST) return null;

  const waitsAt = (rate: number) =>
    sample
      .map(({ cube, heard }) => heard - first.heard - (cube - first.cube) * rate)
      .sort(ascending);
  const around = waitsAt(floor);
  const usual = around[Math.floor(around.length / 2)]! - around[0]!;
  const reach = Math.max(20, usual * 3) / span;
  const rates = Array.from(
    { length: RATES + 1 },
    (_, index) => floor + reach * ((2 * index) / RATES - 1),
  ).filter((rate) => rate >= SLOWEST && rate <= FASTEST);
  const scores = rates.map(
    (rate) => unlikeliness(waitsAt(rate)) + ((rate - 1) / USUAL_SKEW) ** 2 / 2,
  );
  const lowest = Math.min(...scores);
  const weights = scores.map((score) => Math.exp(lowest - score));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return rates.reduce((sum, rate, index) => sum + rate * weights[index]!, 0) / total;
}

/**
 * When each turn was made, in whole milliseconds since the first, never going
 * back. The cube's clock knows how far apart turns were but runs a little fast
 * or slow; this device's is right but hears of each turn late, by a wait that
 * changes, and of several at once. So:
 *
 * 1. Turns whose clock is missing, or goes back, are left for the end.
 * 2. The rate between the clocks is looked for around the line that passes under
 *    all the points (cube's time, time heard): a turn is never heard before it's
 *    made, so the soonest ones say the most. Each rate near it is weighed by how
 *    likely the waits it leaves are, as ordinary ones up to some width and a few
 *    late ones, whatever the width (it's found too), and the answer is the mean
 *    of the rates by that weight. That uses both edges of the ordinary waits and
 *    isn't moved by the late ones; the line alone errs twice as much.
 * 3. A turn's time is the cube's, at that rate. One left out goes where it was
 *    heard, less the usual wait, kept between its neighbours.
 *
 * With fewer than 8 turns, or less than 2 seconds, the cube's clock is taken as
 * right (an error of 3% is less than the waits are), if it roughly agrees with
 * this one. If it doesn't, or the rate is out of ±5%, it isn't a clock we can
 * read, and the times are those at which the turns were heard.
 */
export function timesOf(heard: readonly HeardMove[]): number[] {
  const moves = withPauses(heard);
  const chosen = usable(moves);
  const points = chosen.map((index): Point => ({
    cube: moves[index]!.cubeMs!,
    heard: moves[index]!.heardAt,
  }));
  const rate = rateOf(points);

  const exact: (number | undefined)[] = moves.map(() => undefined);
  let usualWait = 0;
  if (rate !== null) {
    const waits = points.map(({ cube, heard }) => heard - cube * rate).sort(ascending);
    usualWait = waits[Math.floor(waits.length / 2)]!;
    chosen.forEach((index, order) => (exact[index] = points[order]!.cube * rate));
  }

  // The next known time after each turn, for the ones that go between two of them.
  const ceilings: number[] = [];
  let ceiling = Infinity;
  for (let index = moves.length - 1; index >= 0; index--) {
    ceiling = exact[index] ?? ceiling;
    ceilings[index] = ceiling;
  }
  let latest = -Infinity;
  const times = moves.map(({ heardAt }, index) => {
    const time = exact[index] ?? Math.min(heardAt - usualWait, ceilings[index]!);
    latest = Math.max(latest, time);
    return latest;
  });
  return times.map((time) => Math.round(time - times[0]!));
}

/** How long the solve took, in whole milliseconds: from its first turn to its last. */
export function solveTime(moves: readonly HeardMove[]): number {
  return timesOf(moves)[moves.length - 1] ?? 0;
}
