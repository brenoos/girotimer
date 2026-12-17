import type { RefObject } from 'react';

/** The field where times are typed, for the keys that must reach it or pass it. */
export const TIME_ENTRY_ID = 'giro-time-entry';

/** Native: the field takes the focus when it's touched. See timeEntryFocus.web.ts. */
export function useTimeEntryFocus(
  _input: RefObject<{ focus: () => void } | null>,
  _active: boolean,
  _clear: () => void,
) {}
