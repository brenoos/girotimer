import { View } from 'react-native';

import { space } from '../tokens';
import { Mark } from './Mark';
import { Text } from './Text';

/**
 * The mark, what's missing and what to do about it: left-aligned, or in the
 * middle of a panel much wider than it (`centered`).
 */
export function EmptyState({
  title,
  body,
  centered = false,
}: {
  title: string;
  body: string;
  centered?: boolean;
}) {
  const textAlign = centered ? 'center' : 'left';
  return (
    <View
      style={{
        gap: space.xs,
        paddingTop: space.xl,
        maxWidth: 420,
        alignItems: centered ? 'center' : 'flex-start',
        alignSelf: centered ? 'center' : 'auto',
      }}
    >
      <View style={{ marginBottom: space.lg }}>
        <Mark size={56} />
      </View>
      <Text variant="title" style={{ textAlign }}>
        {title}
      </Text>
      <Text variant="body" tone="graphite" style={{ textAlign }}>
        {body}
      </Text>
    </View>
  );
}
