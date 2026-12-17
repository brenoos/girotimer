import { useActiveSession } from '@/db/DatabaseProvider';
import { useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';

/** What times a solve, besides the hand: a cube only follows scrambles of its own puzzle. */
export function useTimingDevice(): 'timer' | 'cube' | null {
  const connected = useDevice((store) => (store.status === 'connected' ? store.kind : null));
  const { puzzle } = useActiveSession();
  return connected === 'cube' && puzzle !== '333' ? null : connected;
}

/** Times are typed in, unless a connected device times them: what it measures is never lost. */
export function useTyping(): boolean {
  const chosen = usePreferences((store) => store.timeEntry === 'typing');
  return useTimingDevice() === null && chosen;
}
