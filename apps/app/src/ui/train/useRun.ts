import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Face, Facelets, Move } from '@/core/cube/state';
import type { DrillResult } from '@/core/drills/drilling';
import {
  addResult,
  beginRun,
  caseAt,
  placeAfter,
  removeResult,
  repeatLast,
  restoreResult,
  type Plan,
  type Run,
} from '@/core/drills/plan';
import type { Order, Target } from '@/core/drills/scrambler';
import type { Drill, DrillKind } from '@/core/drills/types';
import { formatDuration } from '@/core/format/time';
import { useRepository } from '@/db/DatabaseProvider';
import { requestPersistentStorage } from '@/db/persist';
import { usePreferences } from '@/state/preferences';
import { useTrainingChoices } from '@/state/training';
import { useUndo } from '@/state/undo';

import { scrambler } from './scrambler';

/** What was known before the training: by case, or of the whole under null. */
export type Before = (name: string | null) => { mean: number; best: number; count: number } | null;

/** The last try, with all there is to say about it. */
export type Outcome = {
  key: number;
  case: string | null;
  timeMs: number;
  recognitionMs: number | null;
  turns: number | null;
  best: boolean;
  /** The mean until this one; null when it's the first. */
  mean: number | null;
  scramble: readonly Move[];
  facelets: Facelets;
  shortest: number | null;
  face: Face;
};

/** A training under way: what comes next, what was made and where it is kept. */
export function useRun(kind: DrillKind, plan: Plan, before: Before) {
  const { t: translate } = useTranslation();
  const repository = useRepository();
  const precision = usePreferences((store) => store.precision);
  const { crossColor, crossLength } = useTrainingChoices();
  const showUndo = useUndo((store) => store.show);
  const [run, setRun] = useState<Run>(() => beginRun(plan));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** The rows of the tries, once saved; the ones deleted, and their rows while they can be put back. */
  const rows = useRef(new Map<number, string>());
  const removed = useRef(new Set<number>());
  const deletedRows = useRef(new Map<number, Drill>());

  const orderAt = (place: number): Order => ({
    kind,
    case: caseAt(plan, place),
    cross: kind === 'cross' && crossColor === 'any' ? 'any' : 'U',
    length: crossLength,
  });
  const order = run.place === null ? null : orderAt(run.place);
  const target = useTarget(order, run.tries);

  // The one after this is made while this one is.
  const after = run.place === null ? null : placeAfter(plan, run.place);
  const made = target !== null;
  useEffect(() => {
    if (made && after !== null) scrambler().ahead(orderAt(after));
    // What an order has doesn't change during a training.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [made, after]);

  const unsave = async (key: number) => {
    const row = rows.current.get(key);
    const deleted = row === undefined ? undefined : await repository.deleteDrill(row);
    if (deleted) deletedRows.current.set(key, deleted);
  };

  const store = async (key: number, input: Parameters<typeof repository.addDrill>[0]) => {
    try {
      const { id }: Drill = await repository.addDrill(input);
      rows.current.set(key, id);
      // Deleted before it was saved.
      if (removed.current.has(key)) await unsave(key);
      void requestPersistentStorage();
    } catch (error) {
      console.warn('Saving a drill failed:', error);
      const time = formatDuration(input.timeMs, precision);
      showUndo(
        translate('training.notSaved', { time }),
        () => void (removed.current.has(key) || store(key, input)),
        translate('errors.tryAgain'),
      );
    }
  };

  const finish = (of: Target, { timeMs, recognitionMs, turns }: DrillResult) => {
    const name = of.order.case;
    const known = before(name);
    const times = run.results
      .filter((result) => result.case === name)
      .map((result) => result.timeMs);
    const fastest = Math.min(known?.best ?? Infinity, ...times);
    const best = timeMs < fastest && fastest !== Infinity;
    const mean =
      known?.mean ??
      (times.length > 0 ? times.reduce((sum, time) => sum + time, 0) / times.length : null);
    const { scramble, facelets, shortest, face } = of;
    const key = run.tries;
    setRun(addResult(run, { timeMs, best }));
    setOutcome({
      key,
      case: name,
      timeMs,
      recognitionMs,
      turns,
      best,
      mean,
      scramble,
      facelets,
      shortest,
      face,
    });
    void store(key, {
      kind,
      case: name,
      scramble: scramble.join(' '),
      timeMs,
      recognitionMs,
      turns,
      shortest,
    });
  };

  const repeat = () => {
    setRun(repeatLast(run));
    setOutcome(null);
  };

  /** The last try is deleted, with the way back in the undo bar. */
  const remove = () => {
    const result = run.results.find(({ key }) => key === outcome?.key);
    if (!result) return;
    const shown = outcome;
    setRun(removeResult(run, result.key));
    setOutcome(null);
    removed.current.add(result.key);
    const putBack = () => {
      removed.current.delete(result.key);
      setRun((now) => restoreResult(now, result));
      // Back on the screen too, if nothing took its place.
      setOutcome((now) => now ?? shown);
      const row = deletedRows.current.get(result.key);
      deletedRows.current.delete(result.key);
      if (row) void repository.restoreDrill(row);
    };
    unsave(result.key).then(
      () => showUndo(translate('training.deleted'), putBack),
      (error: unknown) => {
        console.warn('Deleting a drill failed:', error);
        putBack();
      },
    );
  };

  return {
    run,
    target,
    outcome,
    finish,
    repeat,
    remove,
    /** The result leaves the screen. */
    dismiss: () => setOutcome(null),
  };
}

/** The scramble to set up; null while it's being made. `turn` tells one try from the next. */
function useTarget(order: Order | null, turn: number): Target | null {
  const [held, setHeld] = useState<{ turn: number; target: Target } | null>(null);
  const asked = useRef(order);
  useEffect(() => {
    asked.current = order;
  });
  useEffect(() => {
    const wanted = asked.current;
    if (wanted === null) return;
    let current = true;
    void scrambler()
      .take(wanted)
      .then((target) => current && setHeld({ turn, target }));
    return () => {
      current = false;
    };
  }, [turn]);
  return order !== null && held?.turn === turn ? held.target : null;
}
