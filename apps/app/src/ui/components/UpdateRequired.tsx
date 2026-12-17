import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { takeStoreUpdate } from '@/ui/storeUpdate';

import { Button } from './Button';
import { Mark } from './Mark';
import { Text } from './Text';

/**
 * Shown in place of the app while a newer version waits in the store
 * (src/ui/storeUpdate.ts). Laid out as `FailureScreen`, but nothing went
 * wrong: the mark keeps its own blue, at rest.
 */
export function UpdateRequired() {
  const { t: translate } = useTranslation();
  return (
    <View style={styles.page}>
      <View style={styles.content} accessibilityRole="alert">
        <View style={styles.mark}>
          <Mark size={56} />
        </View>
        <Text variant="title">{translate('storeUpdate.title')}</Text>
        <Text variant="body" tone="graphite" style={styles.body}>
          {translate('storeUpdate.body')}
        </Text>
        <View style={styles.action}>
          <Button
            label={translate('storeUpdate.action')}
            kind="primary"
            onPress={() => void takeStoreUpdate()}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.space.xl,
    backgroundColor: theme.colors.paper,
  },
  content: { width: '100%', maxWidth: 400 },
  mark: { marginBottom: theme.space.xl },
  body: { marginTop: theme.space.sm },
  action: { alignItems: 'flex-start', marginTop: theme.space.xl },
}));
