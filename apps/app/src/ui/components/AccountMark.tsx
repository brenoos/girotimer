import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { initialOf } from '@/core/account/initial';

import { Icon } from './Icon';
import { Text } from './Text';

/** The softened corner of a sticker, as a share of its side. */
const CORNER = 0.28;
const LETTER = 0.62;

/**
 * Who is signed in, small: the initial on an ink sticker. Signed out it's an
 * outlined person, in the same room.
 */
export function AccountMark({ email, size }: { email: string | null; size: number }) {
  const initial = email === null ? null : initialOf(email);
  if (initial === null) {
    const signedIn = email !== null;
    return (
      <Icon name="account" tone={signedIn ? 'ink' : 'graphite'} size={size} active={signedIn} />
    );
  }
  return (
    <View style={styles.sticker(size)}>
      <Text tone="paper" allowFontScaling={false} style={styles.letter(size)}>
        {initial}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  sticker: (size: number) => ({
    width: size,
    height: size,
    borderRadius: size * CORNER,
    backgroundColor: theme.colors.ink,
    overflow: 'hidden',
  }),
  letter: (size: number) => ({
    fontFamily: theme.fonts.bold,
    fontSize: size * LETTER,
    lineHeight: size,
    letterSpacing: 0,
    textAlign: 'center',
  }),
}));
