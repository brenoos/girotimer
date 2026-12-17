import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useZen } from '@/state/zen';
import { highlighted, type PressState } from '@/ui/press';

import { size } from '../tokens';
import { Tooltip } from './Tooltip';
import { useTooltipTrigger } from './tooltipTrigger';
import { ZenGlyph } from './ZenGlyph';

/** The same room as the header's other buttons. */
export const ZEN_BUTTON_SIZE = size.headerButton;
/** The icon's room, what it lines up by; the lotus is drawn larger, its edges still inside. */
export const ZEN_GLYPH_SIZE = size.headerIcon;

/** How far the lotus goes up to line up with the icons beside it. */
const LIFT = 1.5;

/** Goes into zen mode and comes back, from the same place. */
export function ZenButton() {
  const { t: translate } = useTranslation();
  const active = useZen((store) => store.active);
  const toggle = useZen((store) => store.toggle);
  const tooltip = useTooltipTrigger();
  const label = translate(active ? 'zen.leave' : 'zen.enter');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={() => {
        tooltip.hide();
        toggle();
      }}
      {...tooltip.handlers}
      style={(state: PressState) => styles.button(highlighted(state))}
    >
      <View style={styles.glyph}>
        <ZenGlyph active={active} size={size.headerZenGlyph} />
      </View>
      <Tooltip label={label} keys={['Z']} shown={tooltip.shown} placement="belowEnd" />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: (pressed: boolean) => ({
    width: ZEN_BUTTON_SIZE,
    height: ZEN_BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    opacity: pressed ? 0.6 : 1,
    _web: { opacity: 1, backgroundColor: pressed ? theme.colors.wash : 'transparent' },
  }),
  // The lotus sits low in its grid, under the stars' room.
  glyph: { marginTop: -2 * LIFT },
}));
