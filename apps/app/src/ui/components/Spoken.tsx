import { useEffect } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from './Text';

/** Says something to who can't see it, each time it changes. Nothing is drawn. */
export function Spoken({ children: text }: { children: string }) {
  useEffect(() => {
    if (text && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  if (Platform.OS !== 'web') return null;
  return (
    <View style={styles.spoken} accessibilityLiveRegion="polite">
      <Text>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  spoken: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    opacity: 0,
    pointerEvents: 'none',
  },
}));
