import { useEffect } from 'react';

const ATTRIBUTE = 'data-tab-navigation';

/** Whether the person is moving between controls with Tab. */
export function isKeyboardNavigating(): boolean {
  return document.documentElement.hasAttribute(ATTRIBUTE);
}

/** What Space chooses too; the library only lets it press buttons. */
const CHOSEN_WITH_SPACE = new Set(['radio', 'checkbox', 'switch', 'tab']);

/**
 * Marks the page while focus moves with Tab, so only then is the focus ring
 * drawn (public/index.html). `:focus-visible` alone isn't enough: after a
 * click, any key press (one of the app's shortcuts) makes the browser ring
 * the control that was clicked. A click ends it.
 *
 * Space chooses an option, as it presses a button. While the timer is in front
 * it never gets here: there it times.
 */
export function useKeyboardNavigation() {
  useEffect(() => {
    const root = document.documentElement;
    const down = (event: KeyboardEvent) => {
      // Not when switching apps or browser tabs.
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
      root.setAttribute(ATTRIBUTE, '');
    };
    const point = () => root.removeAttribute(ATTRIBUTE);
    const choose = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const { target } = event;
      if (!(target instanceof HTMLElement)) return;
      if (!CHOSEN_WITH_SPACE.has(target.getAttribute('role') ?? '')) return;
      // The page would scroll.
      event.preventDefault();
      if (!event.repeat) target.click();
    };
    window.addEventListener('keydown', choose);
    window.addEventListener('keydown', down, { capture: true });
    window.addEventListener('pointerdown', point, { capture: true });
    return () => {
      window.removeEventListener('keydown', choose);
      window.removeEventListener('keydown', down, { capture: true });
      window.removeEventListener('pointerdown', point, { capture: true });
    };
  }, []);
}
