import { useLocalSearchParams } from 'expo-router';

import { caseNamed } from '@/core/cube/cases';
import { DRILL_KINDS } from '@/core/drills/types';
import { CHOICES } from '@/ui/train/Choose';
import { TimerSurface } from '@/ui/timer/TimerSurface';
import { TrainView } from '@/ui/train/TrainView';

export default function DrillRoute() {
  const parameters = useLocalSearchParams<{ kind?: string; case?: string; choice?: string }>();
  const kind = DRILL_KINDS.find((each) => each === parameters.kind) ?? 'pll';
  const item = caseNamed(parameters.case ?? '');
  const name = item?.kind === kind ? item.name : null;
  const choice = CHOICES.find((each) => each === parameters.choice) ?? null;
  return (
    <>
      <TrainView key={`${kind} ${name} ${choice}`} kind={kind} name={name} choice={choice} />
      {/* Over the whole page while a solve is under way. */}
      <TimerSurface host="drill" />
    </>
  );
}
