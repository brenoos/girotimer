import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type ComponentRef,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { maximumContentWidth } from '../tokens';
import { MenuHost } from './MenuHost';
import { useOverlayPlace } from './overlayLeave';
import { Text } from './Text';

type ScreenProperties = PropsWithChildren<{
  title?: string;
  /** Element shown at the right of the title, such as a settings link. */
  action?: ReactNode;
  scroll?: boolean;
  /**
   * A modal route: iOS's sheets already start below the status bar, so they
   * skip its inset; Android's cover the whole screen and keep it. (On web the
   * root layout frames these routes in `Overlay`.)
   */
  sheet?: boolean;
  /** A panel of the desk layout (wide web, tablets): no inset, tighter margins, full width. */
  panel?: boolean;
}>;

/** Scrolls the page back up to something above what is in sight. */
export type Reveal = (view: ComponentRef<typeof View> | null) => void;
const RevealContext = createContext<Reveal>(() => {});
export const useReveal = () => useContext(RevealContext);

/** Page frame: paper background, safe area, centered column, optional title. */
export function Screen({
  title,
  action,
  scroll = true,
  sheet = false,
  panel = false,
  children,
}: ScreenProperties) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // In our own side column (a tablet lying down) a sheet runs under the status bar.
  const underStatusBar = useOverlayPlace() === 'side';
  const offset = useRef(0);
  const reveal = useMemo<Reveal>(
    () => (view) => {
      view?.measureInWindow((_x, top) =>
        (scroller.current as unknown as ComponentRef<typeof View> | null)?.measureInWindow(
          (_left, frameTop) => {
            if (top >= frameTop) return;
            scroller.current?.scrollTo({ y: Math.max(0, offset.current + top - frameTop) });
          },
        ),
      );
    },
    [],
  );
  const content = (
    <View style={styles.content(panel)}>
      {title || action ? (
        <View style={styles.header(!!title)}>
          {title ? (
            <Text variant="display" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
          ) : null}
          {action ? <View style={styles.action}>{action}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );

  return (
    <MenuHost style={styles.page(sheet && !underStatusBar, panel)}>
      {scroll ? (
        // A tap on a button counts with the keyboard up, instead of only hiding it.
        <ScrollView
          ref={scroller}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={32}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
          }}
        >
          <RevealContext value={reveal}>{content}</RevealContext>
        </ScrollView>
      ) : (
        content
      )}
    </MenuHost>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  // The status bar inset sits outside the scroll view, so scrolled content is
  // clipped below the clock instead of passing behind it.
  // A desk's panel: the desk's column already starts below the status bar.
  page: (sheet: boolean, panel: boolean) => ({
    flex: 1,
    backgroundColor: theme.colors.paper,
    paddingTop: panel || (sheet && Platform.OS === 'ios') ? 0 : runtime.insets.top,
  }),
  scroll: { flexGrow: 1 },
  content: (panel: boolean) => ({
    width: '100%',
    maxWidth: panel ? undefined : maximumContentWidth,
    alignSelf: 'center',
    paddingHorizontal: panel ? theme.space.lg : theme.space.xl,
    paddingTop: panel ? theme.space.md : theme.space.xl,
    paddingBottom: theme.space.xxl,
    flexGrow: 1,
  }),
  // A title too long to sit beside the actions (a narrow phone, a long name)
  // goes below them, whole, instead of breaking in two lines.
  header: (titled: boolean) => ({
    flexDirection: 'row',
    flexWrap: 'wrap-reverse',
    alignItems: 'center',
    justifyContent: titled ? 'space-between' : 'flex-end',
    columnGap: theme.space.md,
    rowGap: theme.space.sm,
    marginBottom: theme.space.xl,
  }),
  title: { flexShrink: 1 },
  action: { marginLeft: 'auto' },
}));
