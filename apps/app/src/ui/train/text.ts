import type { TFunction } from 'i18next';

import type { DrillKind } from '@/core/drills/types';

/** "Cross", "F2L", "Whole F2L", "PLL". */
export const kindName = (translate: TFunction, kind: DrillKind): string =>
  kind === 'f2lFull' ? translate('training.wholeF2l') : translate(`cube.stages.${kind}`);
