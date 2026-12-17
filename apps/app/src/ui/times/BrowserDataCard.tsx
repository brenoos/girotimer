import { count } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useDatabase, useRepository } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { solves } from '@/db/schema';
import { useAccount } from '@/state/account';
import { usePreferences } from '@/state/preferences';
import { Button } from '@/ui/components/Button';
import { Text } from '@/ui/components/Text';
import { exportData } from '@/ui/exportData';

/** From how many times there is enough to lose. */
const WORTH_KEEPING = 50;

/**
 * Web: the browser may clear a site's data, and then the times are gone. Said
 * once, at the top of the times, when there are enough of them and no account
 * keeps them: a backup, the account, or "Not now". Either way it doesn't come back.
 */
export function BrowserDataCard() {
  const browserDataNoticed = usePreferences((store) => store.browserDataNoticed);
  const { account } = useAccount();
  if (Platform.OS !== 'web' || browserDataNoticed || account) return null;
  return <Counted />;
}

function Counted() {
  const database = useDatabase();
  const { data } = useLiveQuery(database.select({ total: count() }).from(solves));
  const total = data[0]?.total ?? 0;
  return total >= WORTH_KEEPING ? <Card /> : null;
}

function Card() {
  const { t: translate } = useTranslation();
  const repository = useRepository();
  const available = useAccount((store) => store.available);
  const setNoticed = usePreferences((store) => store.setBrowserDataNoticed);
  const [failed, setFailed] = useState(false);

  const backUp = async () => {
    try {
      await exportData(repository, 'json');
      setNoticed(true);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };

  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text variant="bodyStrong">{translate('data.keepTitle')}</Text>
      <Text variant="caption" tone={failed ? 'danger' : 'graphite'}>
        {translate(
          failed ? 'data.exportFailed' : available ? 'data.keepBodyAccount' : 'data.keepBody',
        )}
      </Text>
      <View style={styles.actions}>
        <Button label={translate('data.exportBackup')} kind="primary" onPress={backUp} />
        {available ? (
          <Button
            label={translate('data.keepSignIn')}
            onPress={() => {
              setNoticed(true);
              router.push('/account');
            }}
          />
        ) : null}
        <Button label={translate('common.notNow')} onPress={() => setNoticed(true)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.space.xs,
    marginTop: theme.space.lg,
    paddingVertical: theme.space.md,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.rule,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.space.sm,
    marginTop: theme.space.sm,
  },
}));
