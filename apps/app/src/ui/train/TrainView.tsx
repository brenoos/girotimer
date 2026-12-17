import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { CaseKind } from '@/core/cube/cases';
import { progressOf, shuffled, type Plan } from '@/core/drills/plan';
import { entriesOf, statisticsOf, type Try } from '@/core/drills/records';
import type { DrillKind } from '@/core/drills/types';
import { useDevice } from '@/state/device';
import { useFocusMode } from '@/state/focus';
import { useTrainingChoices } from '@/state/training';

import { Mark } from '../components/Mark';
import { useDocumentTitle } from '../documentTitle';
import { caseLists, Choose, namesOf, Pick, type Choice } from './Choose';
import { CubeDrill } from './CubeDrill';
import { HandDrill } from './HandDrill';
import { random, scrambler } from './scrambler';
import { Summary } from './Summary';
import { kindName } from './text';
import { TrainFrame, useOnDesk } from './TrainFrame';
import { useRun, type Before } from './useRun';
import { useTries } from './useTries';

const isCaseKind = (kind: DrillKind): kind is CaseKind => kind !== 'cross' && kind !== 'f2lFull';

/**
 * A training: what to train (but for the cross, the whole F2L and a case already
 * chosen), the tries one after the other, and, at the end of the plan, what changed.
 * Nothing in it counts in the session.
 */
export function TrainView({
  kind,
  name,
  choice = null,
}: {
  kind: DrillKind;
  name: string | null;
  /** What to train, when it was chosen before coming here (on the desk). */
  choice?: Choice | null;
}) {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('training.title'));
  /** What was known when it began: what is made from here on isn't compared with itself. */
  const [before, setBefore] = useState<readonly Try[] | null>(null);
  const heading = name ?? kindName(translate, kind);
  const deskHeading = name
    ? translate('training.trainCase', { name })
    : translate(`training.trainKind.${kind}`);

  useEffect(() => scrambler().prepare(), []);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/practice'));
  if (before === null) {
    return (
      <TrainFrame
        heading={heading}
        deskHeading={deskHeading}
        closeLabel={translate('common.close')}
        onClose={close}
      >
        <Reading kind={kind} onRead={setBefore} />
      </TrainFrame>
    );
  }
  return (
    <Training
      kind={kind}
      name={name}
      chosen={choice}
      before={before}
      heading={heading}
      deskHeading={deskHeading}
      onClose={close}
    />
  );
}

/** Reads what is known, once: from then on nothing here listens to the database. */
function Reading({ kind, onRead }: { kind: DrillKind; onRead: (tries: readonly Try[]) => void }) {
  const { tries, complete } = useTries([kind]);
  useEffect(() => {
    if (complete) onRead(tries);
  }, [complete, tries, onRead]);
  return (
    <View style={styles.waiting}>
      <Mark size={28} turn={-1} />
    </View>
  );
}

function Training({
  kind,
  name,
  chosen,
  before,
  heading,
  deskHeading,
  onClose,
}: {
  kind: DrillKind;
  name: string | null;
  chosen: Choice | null;
  before: readonly Try[];
  heading: string;
  deskHeading: string;
  onClose: () => void;
}) {
  const { t: translate } = useTranslation();
  const known = useMemo<Before>(() => {
    const groups = new Map<string | null, Try[]>();
    for (const one of before) {
      if (one.kind !== kind) continue;
      groups.set(one.case, [...(groups.get(one.case) ?? []), one]);
    }
    const statistics = new Map(
      [...groups].map(([key, list]) => [key, statisticsOf(list)!] as const),
    );
    return (key) => statistics.get(key) ?? null;
  }, [before, kind]);
  const lists = useMemo(
    () => (isCaseKind(kind) ? caseLists(entriesOf(kind, before)) : { slowest: [], untrained: [] }),
    [kind, before],
  );
  const [plan, setPlan] = useState<Plan | null>(() => {
    if (!isCaseKind(kind) || name !== null) return { cases: [name], endless: true };
    // Chosen on the desk: it begins at once, unless that choice has nothing in it.
    const names = chosen ? namesOf(kind, chosen, lists) : [];
    return names.length > 0 ? { cases: shuffled(names, random), endless: false } : null;
  });
  const [picking, setPicking] = useState(false);
  const start = (names: readonly string[]) =>
    setPlan({ cases: shuffled(names, random), endless: false });

  const [choice, setChoice] = useState<Choice>(lists.slowest.length > 0 ? 'slowest' : 'all');
  const doneWithPicking = () => {
    const picked = isCaseKind(kind) ? useTrainingChoices.getState().picked[kind] : [];
    if (picked.length > 0) setChoice('picked');
    else if (choice === 'picked') setChoice('all');
    setPicking(false);
  };

  if (plan === null && isCaseKind(kind)) {
    const title = translate(`training.trainKind.${kind}`);
    const pick = translate('training.pick');
    return picking ? (
      <TrainFrame
        heading={pick}
        deskHeading={pick}
        closeLabel={translate('common.done')}
        onClose={doneWithPicking}
      >
        <Pick kind={kind} onStart={start} />
      </TrainFrame>
    ) : (
      // Nothing has begun: it closes, it doesn't end.
      <TrainFrame
        heading={title}
        deskHeading={title}
        closeLabel={translate('common.close')}
        onClose={onClose}
      >
        <Choose
          kind={kind}
          lists={lists}
          choice={choice}
          onChoose={setChoice}
          onPick={() => setPicking(true)}
          onStart={start}
        />
      </TrainFrame>
    );
  }
  return (
    <Drilling
      kind={kind}
      plan={plan ?? { cases: [name], endless: true }}
      before={known}
      heading={heading}
      deskHeading={deskHeading}
      onClose={onClose}
    />
  );
}

function Drilling({
  kind,
  plan,
  before,
  heading,
  deskHeading,
  onClose,
}: {
  kind: DrillKind;
  plan: Plan;
  before: Before;
  heading: string;
  deskHeading: string;
  onClose: () => void;
}) {
  const { t: translate } = useTranslation();
  const stage = useOnDesk();
  // What was chosen, with a cube there when it begins: one that is connected in the
  // middle of it changes nothing.
  const [byCube, setByCube] = useState(() => {
    const { status, kind: connected } = useDevice.getState();
    return (
      status === 'connected' &&
      connected === 'cube' &&
      useTrainingChoices.getState().timing === 'cube'
    );
  });
  const [ended, setEnded] = useState(false);
  const training = useRun(kind, plan, before);
  const { run } = training;
  const made = run.results.length > 0;

  // Left in the middle of a try, nothing of it stays.
  useEffect(() => () => useFocusMode.getState().setActive(false), []);

  return (
    <TrainFrame
      heading={heading}
      deskHeading={deskHeading}
      progress={ended ? null : progressOf(run)}
      results={run.results}
      timing={!ended && !byCube}
      quiet={!byCube}
      // Ended in the middle, it shows what was made until then; with nothing
      // made, or once that is on the screen, it closes.
      closeLabel={translate(ended ? 'common.done' : made ? 'training.end' : 'common.close')}
      onClose={ended || !made ? onClose : () => setEnded(true)}
    >
      {ended ? (
        <Summary run={run} before={before} />
      ) : byCube ? (
        <CubeDrill
          kind={kind}
          training={training}
          stage={stage}
          onByHand={() => setByCube(false)}
          onEnd={() => setEnded(true)}
        />
      ) : (
        <HandDrill kind={kind} training={training} stage={stage} onEnd={() => setEnded(true)} />
      )}
    </TrainFrame>
  );
}

const styles = StyleSheet.create(() => ({
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
}));
