import { Linking, Platform, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { STORE_URLS } from '../stores';
import { Text } from './Text';

type Store = { key: 'appStore' | 'googlePlay'; label: string; url: string };

/** The stores worth showing on this device: its own, or both on a computer. */
function storesHere(): Store[] {
  const agent = Platform.OS === 'web' ? navigator.userAgent : '';
  const android = /Android/.test(agent);
  // iPadOS reports itself as a Mac; touch tells them apart.
  const apple =
    !android &&
    (/iPad|iPhone|iPod/.test(agent) ||
      (Platform.OS === 'web' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const all: (Store | null)[] = [
    STORE_URLS.appStore && !android
      ? { key: 'appStore', label: 'App Store', url: STORE_URLS.appStore }
      : null,
    STORE_URLS.googlePlay && !apple
      ? { key: 'googlePlay', label: 'Google Play', url: STORE_URLS.googlePlay }
      : null,
  ];
  return all.filter((store): store is Store => store !== null);
}

/**
 * Web only: browsers may clear the data, so point to the native apps,
 * where it stays put.
 */
export function StoreLinks({ text }: { text: string }) {
  const stores = storesHere();
  return (
    <View style={styles.wrapper}>
      <Text variant="caption" tone="graphite">
        {text}
      </Text>
      {stores.length > 0 ? (
        <View style={styles.links}>
          {stores.map((store) => (
            <Pressable
              key={store.key}
              accessibilityRole="link"
              accessibilityLabel={store.label}
              onPress={() => void Linking.openURL(store.url)}
              style={({ pressed }) => styles.link(pressed)}
            >
              <Text variant="bodyStrong">{store.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: { marginTop: -theme.space.xl, marginBottom: theme.space.xxl, gap: theme.space.md },
  links: { flexDirection: 'row', gap: theme.space.sm },
  link: (pressed: boolean) => ({
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.wash,
    opacity: pressed ? 0.6 : 1,
  }),
}));
