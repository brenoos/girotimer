import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Button } from '@/ui/components/Button';
import { Mark } from '@/ui/components/Mark';
import { Text } from '@/ui/components/Text';
import { useDocumentTitle } from '@/ui/documentTitle';

/**
 * An address no route answers: a mistyped URL on the web, an unknown
 * `giro://` link on a phone. Instead of Expo Router's own page (and its link
 * to the sitemap), ours, with the way back to the timer.
 */
export default function NotFoundScreen() {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('notFound.title'));

  return (
    <View style={styles.page}>
      <View style={styles.content}>
        <View style={styles.mark}>
          {/* The hands off their 3:00, as in FailureScreen, but only a quarter: lost, not broken. */}
          <Mark size={56} tone="graphite" turn={1} />
        </View>
        <Text variant="title" accessibilityRole="header">
          {translate('notFound.title')}
        </Text>
        <Text variant="body" tone="graphite" style={styles.body}>
          {translate('notFound.body')}
        </Text>
        <View style={styles.action}>
          <Button
            label={translate('notFound.timer')}
            kind="primary"
            onPress={() => router.replace('/')}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: runtime.insets.top + theme.space.xl,
    paddingBottom: runtime.insets.bottom + theme.space.xl,
    paddingHorizontal: theme.space.xl,
    backgroundColor: theme.colors.paper,
  },
  content: { width: '100%', maxWidth: 400 },
  mark: { marginBottom: theme.space.xl },
  body: { marginTop: theme.space.sm },
  action: { alignItems: 'flex-start', marginTop: theme.space.xl },
}));
