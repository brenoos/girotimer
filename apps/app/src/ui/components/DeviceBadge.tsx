import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { highlighted, type PressState } from '@/ui/press';

import { useDeviceSummary } from '../deviceSummary';
import { size } from '../tokens';
import { DeviceIcon } from './DeviceIcon';

/**
 * The cube or timer at a glance, always there so it's easy to find. Opens the
 * Bluetooth screen.
 */
export function DeviceBadge() {
  const { t: translate } = useTranslation();
  const { kind, name, connected, low, detail } = useDeviceSummary();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        name === null
          ? translate('bluetooth.none')
          : connected
            ? translate('bluetooth.connectedTo', { name })
            : `${name}, ${detail}`
      }
      onPress={() => router.push('/bluetooth')}
      style={(state: PressState) => styles.badge(highlighted(state))}
    >
      <DeviceIcon device={kind} connected={connected} low={low} size={size.headerIcon} />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  badge: (pressed: boolean) => ({
    width: size.headerButton,
    height: size.headerButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    opacity: pressed ? 0.6 : 1,
    _web: { opacity: 1, backgroundColor: pressed ? theme.colors.wash : 'transparent' },
  }),
}));
