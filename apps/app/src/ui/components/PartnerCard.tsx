import { getCalendars, getLocales } from 'expo-localization';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Icon } from './Icon';
import { Text } from './Text';
import { PARTNER_STORE, partnerStoreShown } from '@/core/partner';
import { canCopy, copyText } from '@/ui/clipboard';
import { highlighted, type PressState } from '@/ui/press';

/** How long the pill says the coupon was copied. */
const COPIED_MS = 3000;

// The store's own mark, as its site shows it.
const logo = require('../../../assets/partner/oncube.png') as number;

/**
 * The partner store, at the end of the Bluetooth screen: where to buy a smart
 * cube or a smart timer, and the coupon to use there. The one block in the
 * store's purple, with its mark. The coupon's pill copies the code, and the
 * button opens the store. Only for a device in Brazil, where the store sells.
 */
export function PartnerCard() {
  const shown = partnerStoreShown(getLocales()[0]?.regionCode, getCalendars()[0]?.timeZone);
  return shown ? <PartnerBlock /> : null;
}

function PartnerBlock() {
  const { t: translate } = useTranslation();
  const { name, url, coupon } = PARTNER_STORE;
  // Said in the pill itself: a notice would be hidden under the sheet.
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    if (await copyText(coupon)) setCopied(true);
  };
  const open = () => {
    Linking.openURL(url).catch((error: unknown) =>
      console.warn('Opening the partner store failed:', error),
    );
  };
  const code = (
    <>
      <Text variant="caption" style={styles.couponLabel} accessibilityLiveRegion="polite">
        {translate(copied ? 'partner.copied' : 'partner.coupon')}
      </Text>
      <Text variant="caption" style={styles.code}>
        {coupon}
      </Text>
    </>
  );
  return (
    <View style={styles.block}>
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={styles.tile}>
            <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
          </View>
          <View style={styles.words}>
            <Text variant="bodyStrong">{translate('partner.title')}</Text>
          </View>
        </View>
        <Text variant="caption" tone="graphite">
          {translate('partner.body', { store: name })}
        </Text>
        <View style={styles.foot}>
          {canCopy ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={translate(copied ? 'partner.copiedLabel' : 'partner.copyLabel', {
                coupon,
              })}
              hitSlop={4}
              onPress={() => void copy()}
              style={(state: PressState) => styles.coupon(highlighted(state))}
            >
              {code}
              <Icon name={copied ? 'check' : 'copy'} tone="partner" size={18} />
            </Pressable>
          ) : (
            // A build that can't copy: the coupon is there to read and type.
            <View style={styles.coupon(false)}>{code}</View>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={translate('partner.actionLabel', { store: name })}
            hitSlop={4}
            onPress={open}
            style={(state: PressState) => styles.action(state.pressed, !!state.hovered)}
          >
            <Text variant="caption" style={styles.actionLabel}>
              {translate('partner.action', { store: name })}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The space above is on a view of its own: the block has its style already.
  block: { marginTop: theme.space.xxl },
  card: {
    gap: theme.space.md,
    padding: theme.space.lg,
    borderRadius: theme.radius.md + 4,
    backgroundColor: theme.colors.partnerWash,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  // The mark is dark purple with see-through lines: it needs a light ground in both themes.
  tile: {
    padding: theme.space.xs,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.partnerOnFill,
  },
  logo: { width: 36, height: 36 },
  words: { flex: 1, minWidth: 0 },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.space.sm,
  },
  // Dashed, as a coupon to cut out. Pressing it copies the code.
  coupon: (pressed: boolean) => ({
    opacity: pressed ? 0.7 : 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    height: 36,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.colors.partnerText,
  }),
  couponLabel: { color: theme.colors.partnerText },
  code: { color: theme.colors.partnerText, fontFamily: theme.fonts.semibold, letterSpacing: 1 },
  // Pressed and hovered as the primary Button.
  action: (pressed: boolean, hovered: boolean) => ({
    opacity: pressed ? 0.7 : hovered ? 0.85 : 1,
    height: 36,
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.partnerFill,
  }),
  actionLabel: { color: theme.colors.partnerOnFill, fontFamily: theme.fonts.semibold },
}));
