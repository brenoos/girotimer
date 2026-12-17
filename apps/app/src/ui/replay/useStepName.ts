import { useTranslation } from 'react-i18next';

import type { Part } from '@/core/replay/compare';

const PAIRS: readonly Part[] = ['pair1', 'pair2', 'pair3', 'pair4'];

export const isPair = (part: Part) => PAIRS.includes(part);

/** What a stage or a pair is called, and the word for when it was skipped. */
export function useStepName() {
  const { t: translate } = useTranslation();
  return {
    nameOf: (part: Part): string =>
      isPair(part)
        ? translate('replay.pair', { number: PAIRS.indexOf(part) + 1 })
        : translate(`cube.stages.${part}`),
    skippedWord: (part: Part): string =>
      translate(isPair(part) ? 'replay.skipped.pair' : 'replay.skipped.stage'),
  };
}
