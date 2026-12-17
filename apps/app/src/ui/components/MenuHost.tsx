import {
  createContext,
  use,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

type Frame = { x: number; y: number; width: number; height: number };

type MenuHostValue = {
  /** Where something is inside the screen, and the screen's own size. */
  measure: (
    view: ComponentRef<typeof View>,
    then: (frame: Frame, screen: { width: number; height: number }) => void,
  ) => void;
  /** Draws over the whole screen, with what closes it; null takes it away. */
  show: (menu: ReactNode, close?: () => void) => void;
  /**
   * The host fills a window of its own (a `Modal`), which hears Back and Escape
   * itself and closes the menu with them: the menu leaves Escape alone, or the
   * same key would close the window too, when released.
   */
  ownWindow: boolean;
};

export type MenuHostHandle = {
  /** Closes the menu that is open, if any, and says whether there was one. */
  closeMenu: () => boolean;
};

const MenuHostContext = createContext<MenuHostValue | null>(null);

/**
 * The room a screen lends to the menus opened in it. They are drawn in the
 * screen itself, not in a window of their own: inside a native sheet, positions
 * count from the sheet, and a window would put the menu somewhere else.
 */
export function MenuHost({
  ref,
  style,
  ownWindow = false,
  onOpenChange,
  children,
}: {
  ref?: Ref<MenuHostHandle>;
  style: StyleProp<ViewStyle>;
  ownWindow?: boolean;
  /** A menu opened or closed. Keep it the same between renders. */
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const host = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState<ReactNode>(null);
  const closeOpen = useRef<(() => void) | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      closeMenu: () => {
        if (!closeOpen.current) return false;
        closeOpen.current();
        return true;
      },
    }),
    [],
  );
  const value = useMemo<MenuHostValue>(
    () => ({
      // Both in the same terms, whatever they count from, so the difference is
      // right inside a sheet and with the content scrolled (which measureLayout
      // leaves out).
      measure: (view, then) =>
        host.current?.measureInWindow((hostX, hostY, hostWidth, hostHeight) =>
          view.measureInWindow((x, y, width, height) =>
            then(
              { x: x - hostX, y: y - hostY, width, height },
              { width: hostWidth, height: hostHeight },
            ),
          ),
        ),
      show: (next, close) => {
        closeOpen.current = close ?? null;
        setMenu(next);
        onOpenChange?.(next !== null);
      },
      ownWindow,
    }),
    [ownWindow, onOpenChange],
  );
  return (
    <View ref={host} collapsable={false} style={style}>
      <MenuHostContext value={value}>{children}</MenuHostContext>
      {menu}
    </View>
  );
}

export function useMenuHost(): MenuHostValue {
  const host = use(MenuHostContext);
  if (!host) throw new Error('A menu needs a MenuHost around it (Screen and Sheet have one)');
  return host;
}
