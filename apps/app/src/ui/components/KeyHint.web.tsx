import { useTranslation } from 'react-i18next';

import { usePreferences } from '@/state/preferences';
import { hasKeyboard } from '@/ui/keyboard';

import { Tooltip } from './Tooltip';

/**
 * A button's key, under it while it's hovered: "Shortcut" and the keycap
 * (see Tooltip). Only on a computer, with the shortcuts on.
 */
export function KeyHint({ keys, shown }: { keys: readonly string[]; shown: boolean }) {
  const { t: translate } = useTranslation();
  const turnedOn = usePreferences((store) => store.keyboardShortcuts);
  if (!hasKeyboard || !turnedOn) return null;
  return (
    <Tooltip label={translate('common.shortcut')} keys={keys} shown={shown} placement="below" />
  );
}
