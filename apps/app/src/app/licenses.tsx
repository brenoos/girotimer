import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { paragraphs } from '@/core/legal/paragraphs';
import { Button } from '@/ui/components/Button';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Text } from '@/ui/components/Text';
import { useDocumentTitle } from '@/ui/documentTitle';

// The files themselves, bundled as text (babel.config.js): what the app shows
// is what the repository and the web (/third-party.txt) have.
import license from '../../../../LICENSE';
import thirdParty from '../../public/third-party.txt';

/** Worked out once: the GPL is long, and it never changes while the app runs. */
let texts: { thirdParty: string[][]; license: string[][] } | null = null;
const readTexts = () =>
  (texts ??= { thirdParty: paragraphs(thirdParty), license: paragraphs(license) });

/** The works Giro uses with their licenses, then the GPL itself, in full (GPLv3 §4). */
export default function LicensesScreen() {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('licenses.title'));
  const leave = useOverlayLeave();
  const close = () => leave(() => (router.canGoBack() ? router.back() : router.replace('/about')));
  const { thirdParty: notices, license: gpl } = readTexts();

  return (
    <Screen
      title={translate('licenses.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      <Text variant="caption" tone="graphite" style={styles.intro}>
        {translate('licenses.intro')}
      </Text>
      <Section title={translate('licenses.thirdParty')} blocks={notices} />
      <Section title={translate('licenses.gpl')} blocks={gpl} />
    </Screen>
  );
}

function Section({ title, blocks }: { title: string; blocks: string[][] }) {
  return (
    <View style={styles.section}>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {blocks.map((lines, index) =>
        // A line of dashes between two parts of a text: a hairline here.
        lines.length === 1 && /^-+$/.test(lines[0] ?? '') ? (
          <View key={index} style={styles.rule} />
        ) : (
          <Text key={index} variant="body" tone="graphite" selectable>
            {lines.join('\n')}
          </Text>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  intro: { marginTop: -theme.space.md, marginBottom: theme.space.xl },
  section: { gap: theme.space.md, marginBottom: theme.space.xxl },
  rule: { height: 1, marginVertical: theme.space.sm, backgroundColor: theme.colors.rule },
}));
