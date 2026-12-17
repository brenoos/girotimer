import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Icon } from './Icon';
import { Text } from './Text';

/** What an action deletes, said before it's chosen: a sign and red text. */
export function Warning({ children }: { children: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.sign}>
        <Icon name="warning" tone="danger" size={16} />
      </View>
      <Text variant="caption" tone="danger" style={styles.text}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: 'row', gap: theme.space.xs, marginTop: theme.space.xs },
  sign: { marginTop: 1 },
  text: { flex: 1 },
}));
