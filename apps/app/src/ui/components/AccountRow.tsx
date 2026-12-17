import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { highlighted, type PressState } from '@/ui/press';

import { AccountMark } from './AccountMark';
import { Text } from './Text';

const STICKER = 48;
/** An outline gets heavier as it grows: the person stays smaller than the sticker. */
const PERSON = 36;

/**
 * The account at the top of Settings, larger than the rows under it: who is
 * signed in is what the screen opens on. `email` is null when signed out or
 * when the sign-in expired.
 */
export function AccountRow({
  email,
  label,
  detail,
  onPress,
}: {
  email: string | null;
  label: string;
  detail: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={(state: PressState) => styles.row(highlighted(state))}
    >
      <AccountMark email={email} size={email === null ? PERSON : STICKER} />
      <View style={styles.labels}>
        {/* A long email broken in two reads as two; the account's screen has it whole. */}
        <Text variant="lead" numberOfLines={1}>
          {label}
        </Text>
        {detail ? (
          <Text variant="body" tone="graphite">
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    paddingVertical: theme.space.md,
    marginBottom: theme.space.xxl,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  labels: { flex: 1 },
}));
