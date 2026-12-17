import type { TFunction } from 'i18next';

import type { StepId } from '@/core/cube/types';

/** "Cross", "Pair 1", "OLL". */
export function stepName(translate: TFunction, step: StepId): string {
  return step === 'cross' || step === 'oll' || step === 'pll'
    ? translate(`cube.stages.${step}`)
    : translate('stages.pair', { number: Number(step.slice(-1)) });
}
