import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useAccount } from '@/state/account';
import { highlighted, type PressState } from '@/ui/press';

import { size } from '../tokens';
import { AccountMark } from './AccountMark';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';
import { useTooltipTrigger } from './tooltipTrigger';

/**
 * The account at a glance: an outlined person when signed out, the initial on
 * a sticker when signed in (shape, not only color), and a dot only when it
 * needs something from the person. Opens the account screen, or, with
 * `opens="settings"` (the timer's header, where it is the way to Settings),
 * Settings, whose first row is the account, at the size of the buttons beside
 * it. Builds without accounts don't show it, or show Settings' icon in its
 * place.
 */
export function AccountBadge({ opens = 'account' }: { opens?: 'account' | 'settings' }) {
  const { t: translate } = useTranslation();
  const tooltip = useTooltipTrigger();
  const { available, account, expired, choice } = useAccount();
  const toSettings = opens === 'settings';
  if (!available && !toSettings) return null;

  const iconSize = toSettings ? size.headerIcon : 20;

  const signedIn = available && account !== null && !expired;
  const needsPerson = available && (expired || choice !== null);
  const accountLabel = !available
    ? null
    : needsPerson
      ? translate('account.needsYou')
      : account
        ? translate('account.signedInAs', { email: account.email })
        : translate('account.signIn');
  const settingsLabel = translate('sessions.settings');
  const label = toSettings
    ? [settingsLabel, accountLabel].filter(Boolean).join(', ')
    : (accountLabel ?? '');

  // The label is short: the shelf it hangs over is narrow.
  const hoverLabel = toSettings ? settingsLabel : !needsPerson && account ? account.email : label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      // In the header it has its whole room; a slop would reach into the next button.
      hitSlop={toSettings ? undefined : 10}
      onPress={() => {
        tooltip.hide();
        router.push(toSettings ? '/settings' : '/account');
      }}
      {...tooltip.handlers}
      style={(state: PressState) => styles.badge(toSettings, highlighted(state))}
    >
      <View style={styles.icon(iconSize)}>
        {available ? (
          <AccountMark email={signedIn && account ? account.email : null} size={iconSize} />
        ) : (
          <Icon name="settings" tone="graphite" size={iconSize} />
        )}
        {needsPerson ? <View style={styles.dot} /> : null}
      </View>
      <Tooltip label={hoverLabel} shown={tooltip.shown} placement="belowEnd" />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  badge: (inHeader: boolean, pressed: boolean) => ({
    width: inHeader ? size.headerButton : 36,
    height: inHeader ? size.headerButton : 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    _web: { backgroundColor: pressed ? theme.colors.wash : 'transparent' },
  }),
  icon: (side: number) => ({ width: side, height: side }),
  // A ring of paper keeps the dot apart from the icon's stroke.
  dot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: theme.colors.paper,
    backgroundColor: theme.colors.danger,
  },
}));
