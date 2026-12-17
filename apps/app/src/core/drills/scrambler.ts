import { FACES, SOLVED, type Face, type Facelets, type Move } from '../cube/state';
import { caseNamed } from '../cube/cases';
import { crossLength, prepareCross } from '../cube/solver/cross';
import type { Random } from '../cube/solver/cubies';
import { now } from '../cube/solver/search';
import type { Solver } from '../cube/solver/solver';
import {
  runsToAvoid,
  startTraining,
  type CrossLength,
  type ScrambleSearch,
  type Training,
} from '../cube/solver/training';
import type { CrossChoice } from './done';
import type { DrillGoal } from './drilling';
import type { DrillKind } from './types';
import { startWay } from './way';

/** The face of everything but a cross of any color: white. */
export const CROSS: Face = 'U';
/** A cross of a single turn takes no time: the first turn starts it. */
export const SHORTEST_CROSS = 2;

/** What to set up. */
export type Order = {
  kind: DrillKind;
  /** Null for the cross and the whole F2L. */
  case: string | null;
  /** Only for the cross. */
  cross: CrossChoice;
  length: CrossLength;
};

export type Target = {
  order: Order;
  /** From a solved cube, with white up and green in front. */
  scramble: readonly Move[];
  facelets: Facelets;
  /** Only for the cross: how many turns the shortest one takes, and the face it is on. */
  shortest: number | null;
  face: Face;
};

const keyOf = ({ kind, case: name, cross, length }: Order) =>
  kind === 'cross' ? `cross ${cross} ${length}` : `${kind} ${name ?? ''}`;

const algorithmOf = ({ case: name }: Order) => (name && caseNamed(name)?.algorithm) || [];

function trainingOf(order: Order): Training {
  const algorithm = algorithmOf(order);
  switch (order.kind) {
    case 'cross':
      return { step: 'cross', cross: order.cross, length: order.length };
    case 'f2lFull':
      return { step: 'f2l', cross: CROSS };
    case 'f2l':
      return { step: 'pair', cross: CROSS, algorithm };
    case 'oll':
      return { step: 'orientation', cross: CROSS, algorithm };
    case 'pll':
      return { step: 'permutation', cross: CROSS, algorithm };
  }
}

/** The face with the shortest cross, the first of two alike. */
export function shortestFace(
  facelets: Facelets,
  cross: CrossChoice,
): { face: Face; length: number } {
  const faces = cross === 'any' ? FACES : [cross];
  return faces
    .map((face) => ({ face, length: crossLength(facelets, face) }))
    .reduce((best, next) => (next.length < best.length ? next : best));
}

export const goalOf = ({ order, facelets }: Target): DrillGoal => ({
  kind: order.kind,
  cross: order.kind === 'cross' ? order.cross : CROSS,
  facelets,
});

/** A task that goes on a slice at a time: true when it's over. */
type Job = { step: (budgetMs: number) => boolean; done: () => void; urgent: boolean };

/** How many scrambles are kept for later, each of another order. */
const MOST_KEPT = 4;

export type Scrambler = {
  /** Makes the tables, when there's nothing else to do. */
  prepare: () => void;
  /** Has a scramble ready for when it's asked for. */
  ahead: (order: Order) => void;
  take: (order: Order) => Promise<Target>;
  /** Turns from where the cube is to the target; null when it isn't a cube. */
  wayTo: (target: Target, from: Facelets) => Promise<readonly Move[] | null>;
};

/**
 * Scrambles to train, made in slices that give the screen its turn. Whoever is
 * waiting comes first; what is made ahead waits while a time is being made.
 */
export function createScrambler({
  solver,
  random,
  later,
  isTiming,
  sliceMs = 6,
}: {
  solver: Solver;
  random: Random;
  later: (task: () => void, waitMs: number) => void;
  isTiming: () => boolean;
  sliceMs?: number;
}): Scrambler {
  const jobs: Job[] = [];
  const kept = new Map<string, Target>();
  /** The search for each order, so that asking for what is being made doesn't begin again. */
  const making = new Map<string, Job>();
  const waiting = new Map<string, ((target: Target) => void)[]>();
  let scheduled = false;

  function schedule(waitMs: number) {
    if (scheduled || jobs.length === 0) return;
    scheduled = true;
    later(run, waitMs);
  }

  function run() {
    scheduled = false;
    const job = jobs.find(({ urgent }) => urgent) ?? jobs[0];
    if (!job) return;
    if (!job.urgent && isTiming()) return schedule(200);
    if (job.step(sliceMs)) {
      jobs.splice(jobs.indexOf(job), 1);
      job.done();
    }
    schedule(0);
  }

  function add(job: Job) {
    jobs.push(job);
    schedule(0);
  }

  function make(order: Order, urgent: boolean) {
    const key = keyOf(order);
    const before = making.get(key);
    if (before) {
      before.urgent ||= urgent;
      return;
    }
    const training = trainingOf(order);
    let search: ScrambleSearch | null = null;
    let target: Target | null = null;
    const job: Job = {
      urgent,
      step(budgetMs) {
        search ??= startTraining(solver, random, training);
        if (!search.step(budgetMs)) return false;
        const { scramble, facelets } = search.scramble()!;
        const best = order.kind === 'cross' ? shortestFace(facelets, order.cross) : null;
        search = null;
        if (best && best.length < SHORTEST_CROSS) return false;
        target = {
          order,
          scramble,
          facelets,
          shortest: best?.length ?? null,
          face: best?.face ?? CROSS,
        };
        return true;
      },
      done() {
        making.delete(key);
        const asking = waiting.get(key) ?? [];
        const first = asking.shift();
        if (asking.length > 0) make(order, true);
        else waiting.delete(key);
        if (first) first(target!);
        else keep(key, target!);
      },
    };
    making.set(key, job);
    add(job);
  }

  function keep(key: string, target: Target) {
    kept.delete(key);
    kept.set(key, target);
    for (const oldest of kept.keys()) {
      if (kept.size <= MOST_KEPT) break;
      kept.delete(oldest);
    }
  }

  return {
    prepare() {
      const step = (budgetMs: number) => {
        const start = now();
        return solver.prepare(budgetMs) && prepareCross(Math.max(1, budgetMs - (now() - start)));
      };
      add({ step, done: () => {}, urgent: false });
    },
    ahead(order) {
      if (!kept.has(keyOf(order))) make(order, false);
    },
    take(order) {
      const key = keyOf(order);
      const ready = kept.get(key);
      if (ready) {
        kept.delete(key);
        return Promise.resolve(ready);
      }
      return new Promise((resolve) => {
        waiting.set(key, [...(waiting.get(key) ?? []), resolve]);
        make(order, true);
      });
    },
    wayTo({ order, scramble, facelets }, from) {
      if (from === SOLVED) return Promise.resolve(scramble);
      const search = startWay(solver, random, from, facelets, runsToAvoid(algorithmOf(order)));
      return new Promise((resolve) =>
        add({ step: search.step, done: () => resolve(search.way()), urgent: true }),
      );
    },
  };
}
