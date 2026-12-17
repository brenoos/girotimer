import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

type Entry = { screen: string | null; focused: boolean };

/** Everything that names the tab, in the order it appeared. */
const entries: Entry[] = [];
let original: string | null = null;

function show() {
  let named: Entry | undefined;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (entry.focused && entry.screen !== null) {
      named = entry;
      break;
    }
  }
  original ??= document.title;
  document.title = named ? `Giro – ${named.screen}` : original;
}

/**
 * Web: names the browser tab after the screen ("Giro – Times"). The name
 * comes from the screen in focus, the latest of them: a sheet over a page
 * names it while it is open, and closing it gives the page's name back, even
 * if the page changed its own in the meantime (each name is kept, never the
 * title that happened to be there). `null` leaves the title to others (a
 * panel inside a screen that names itself).
 */
export function useDocumentTitle(screen: string | null) {
  const focused = useIsFocused();
  const entry = useRef<Entry | null>(null);
  const web = Platform.OS === 'web' && typeof document !== 'undefined';

  useEffect(() => {
    if (!web) return;
    const own: Entry = { screen: null, focused: false };
    entry.current = own;
    entries.push(own);
    return () => {
      entries.splice(entries.indexOf(own), 1);
      entry.current = null;
      show();
    };
  }, [web]);

  useEffect(() => {
    const own = entry.current;
    if (!web || own === null) return;
    own.screen = screen;
    own.focused = focused;
    show();
  }, [web, screen, focused]);
}
