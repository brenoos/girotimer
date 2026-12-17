/**
 * Single keys on a computer, which can be turned off. What the timer needs
 * isn't here and always works: Space, any key to stop, Enter and Escape.
 */
export type ShortcutId = 'plusTwo' | 'dnf' | 'delete' | 'zen' | 'shelf' | 'ledger';
export type Shortcut = { id: ShortcutId; key: string };

/**
 * The shortcuts that work in this window: the sessions and times columns are
 * only there on wide ones.
 */
export function shortcutsFor({ desk, shelf }: { desk: boolean; shelf: boolean }): Shortcut[] {
  const list: Shortcut[] = [
    { id: 'plusTwo', key: '2' },
    { id: 'dnf', key: 'D' },
    { id: 'delete', key: '⌫' },
    { id: 'zen', key: 'Z' },
  ];
  if (desk && shelf) list.push({ id: 'shelf', key: '<' });
  if (desk) list.push({ id: 'ledger', key: '>' });
  return list;
}

/** While times are typed the field has every other key: its digits, its Backspace. */
export const worksTyping = (id: ShortcutId) => id === 'zen';
