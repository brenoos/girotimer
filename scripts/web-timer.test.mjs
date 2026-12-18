// The timer's keys and touches in the exported web app, in Chrome: each acts
// on the solve under way and on nothing else (QA of 17/12/2026: timer-1,
// mobile-2, timer-5, timer-4 and practice-1).
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { openBrowser, readTranslations } from './web-browser.mjs';

const ENGLISH = readTranslations('en-US');

const DESK = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

/** name → [key, code, key code] */
const KEYS = {
  Space: [' ', 'Space', 32],
  2: ['2', 'Digit2', 50],
  d: ['d', 'KeyD', 68],
  z: ['z', 'KeyZ', 90],
  Backspace: ['Backspace', 'Backspace', 8],
  Delete: ['Delete', 'Delete', 46],
  ',': [',', 'Comma', 188],
  '.': ['.', 'Period', 190],
  Escape: ['Escape', 'Escape', 27],
};

/** A solve's card in the list: its time, a +2's with a "+", or DNF. */
const SOLVE_LABEL = /^(DNF|(\d+:)?\d+\.\d+\+?)$/;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const quote = (value) => JSON.stringify(value);
const byLabel = (label, role = 'button') => `[role="${role}"][aria-label=${quote(label)}]`;
const TIMER_NUMBER = byLabel(ENGLISH.tabs.timer, 'timer');
const DRILL_NUMBER = byLabel(ENGLISH.training.time, 'timer');

describe('the timer on the web', () => {
  let browser;
  let page;

  beforeAll(async () => {
    browser = await openBrowser(inject('webExport'));
    page = browser.page;
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  }, 30_000);

  /** Opens a page in English, with what the app would choose for the rest, once it can be used. */
  async function open(path, screen, { touch = false, ready = TIMER_NUMBER } = {}) {
    await page.send('Emulation.setDeviceMetricsOverride', screen);
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 5 });
    const bootstrap = await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.localStorage.setItem('preferences', ${quote(
        JSON.stringify({ language: 'en-US', theme: 'light' }),
      )});`,
    });
    const loaded = page.waitForEvent('Page.loadEventFired', 20_000);
    await page.send('Page.navigate', { url: `${browser.origin}${path}` });
    await loaded;
    await page.send('Page.removeScriptToEvaluateOnNewDocument', {
      identifier: bootstrap.identifier,
    });
    // A computer with a mouse, or a phone with a finger: what the app reads to
    // tell them apart (`hasKeyboard`), whatever system runs the test.
    expect(
      await page.evaluate(`window.matchMedia('(hover: hover) and (pointer: fine)').matches`),
      'a mouse',
    ).toBe(!touch);
    // Until the opening is over it covers the app and takes every touch.
    await waitUntilReachable(ready);
  }

  /** Opens a training once its first case is there to solve. */
  async function openDrill(path, screen, options = {}) {
    await open(path, screen, { ...options, ready: DRILL_NUMBER });
    await page.waitFor(
      `document.querySelector(${quote(`[aria-label=${quote(ENGLISH.timer.generating)}]`)}) === null`,
    );
  }

  async function waitUntilReachable(selector) {
    await page.waitFor(
      `(() => {
        const element = document.querySelector(${quote(selector)});
        if (!element) return false;
        const bounds = element.getBoundingClientRect();
        return element.contains(
          document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2),
        );
      })()`,
      20_000,
    );
  }

  async function centerOf(selector) {
    const point = await page.evaluate(`(() => {
      const element = document.querySelector(${quote(selector)});
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    })()`);
    expect(point, selector).not.toBeNull();
    return point;
  }

  async function key(name, type) {
    const [value, code, keyCode] = KEYS[name];
    await page.send('Input.dispatchKeyEvent', {
      type,
      key: value,
      code,
      // Not the system's own code: on a Mac, Windows' codes are other keys, and
      // one the page leaves alone becomes a shortcut of Chrome's (About Chrome).
      windowsVirtualKeyCode: keyCode,
      // The character too, as a keyboard types it.
      ...(type === 'keyDown' && value.length === 1 ? { text: value } : {}),
    });
  }

  async function typeKey(name) {
    await key(name, 'keyDown');
    await pause(40);
    await key(name, 'keyUp');
  }

  /**
   * A tap, by finger or by mouse. Once a finger leaves, a phone's browser
   * sends the mouse's events and a click to what is under the point by then,
   * and so does Chrome on a Mac; headless Chrome on Linux (CI) sends none.
   * There they are sent here, as the browser would: only if it sent none and
   * nothing took the touch (a touch the page took makes no click).
   */
  async function tap({ x, y }, { touch, holdMs = 50 }) {
    if (touch) {
      await page.evaluate(`(() => {
        window.lastTouch = { mouse: false, events: [] };
        if (window.watchingTouches) return;
        window.watchingTouches = true;
        for (const type of ['mousedown', 'mouseup', 'click']) {
          window.addEventListener(type, () => { window.lastTouch.mouse = true; }, true);
        }
        for (const type of ['pointerdown', 'touchstart', 'touchend']) {
          window.addEventListener(type, (event) => window.lastTouch.events.push(event), true);
        }
      })()`);
    }
    await page.send('Input.synthesizeTapGesture', {
      x,
      y,
      duration: holdMs,
      tapCount: 1,
      gestureSourceType: touch ? 'touch' : 'mouse',
    });
    if (!touch) return;
    await page.evaluate(`new Promise((resolve) => setTimeout(() => {
      const { mouse, events } = window.lastTouch;
      if (!mouse && !events.some((event) => event.defaultPrevented)) {
        for (const type of ['mousedown', 'mouseup', 'click']) {
          document.elementFromPoint(${x}, ${y})?.dispatchEvent(
            new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: ${x}, clientY: ${y}, detail: 1 }),
          );
        }
      }
      resolve();
    }, 300))`);
  }

  /** From here on, what the page hears of pointers and clicks (see `heard`). */
  const listen = () =>
    page.evaluate(`(() => {
      window.heardEvents = [];
      if (window.listening) return;
      window.listening = true;
      for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
        window.addEventListener(type, (event) => window.heardEvents.push(event), true);
      }
    })()`);

  /** What the page heard since `listen`: each event, its target, and whether something took it. */
  const heard = () =>
    page.evaluate(`window.heardEvents.map((event) => {
      const labelled = event.target instanceof Element ? event.target.closest('[aria-label]') : null;
      return [event.type, labelled?.getAttribute('aria-label') ?? event.target?.nodeName, event.defaultPrevented ? 'taken' : 'free', event.isTrusted ? '' : '(sent by the test)'].join(' ').trim();
    })`);

  const readNumber = (selector) =>
    page.evaluate(`(() => {
      const element = document.querySelector(${quote(selector)});
      return element ? (element.value ?? element.textContent) : null;
    })()`);

  /** Whether the number moves: a solve runs. */
  const running = (selector) =>
    page.evaluate(`new Promise((resolve) => {
      const read = () => {
        const element = document.querySelector(${quote(selector)});
        return element ? (element.value ?? element.textContent) : null;
      };
      const before = read();
      setTimeout(() => resolve(read() !== before), 150);
    })`);

  async function waitUntilRunning(selector, timeoutMs = 5_000) {
    const deadline = Date.now() + timeoutMs;
    while (!(await running(selector))) {
      if (Date.now() > deadline) return false;
    }
    return true;
  }

  /**
   * Space held until the timer is ready, then released: the time runs. Again
   * if it didn't: a training's timer waits for its first scramble.
   */
  async function startWithSpace(selector = TIMER_NUMBER) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await key('Space', 'keyDown');
      await pause(700);
      await key('Space', 'keyUp');
      if (await waitUntilRunning(selector, 1_500)) return;
    }
    throw new Error(`The time never started (${selector}).`);
  }

  /** The solves in the desk's list, newest first. */
  const deskSolves = () =>
    page.evaluate(`(() => {
      const grip = document.querySelector(${quote(byLabel(ENGLISH.desk.hideLedger))});
      const ledger = grip ? grip.getBoundingClientRect().right : Infinity;
      return Array.from(document.querySelectorAll('[role="button"]'))
        .filter((card) => card.getBoundingClientRect().left >= ledger)
        .map((card) => card.getAttribute('aria-label') ?? '')
        .filter((label) => ${SOLVE_LABEL}.test(label));
    })()`);

  async function waitForSolves(count) {
    await page.waitFor(`(() => {
      const grip = document.querySelector(${quote(byLabel(ENGLISH.desk.hideLedger))});
      const ledger = grip ? grip.getBoundingClientRect().right : Infinity;
      return Array.from(document.querySelectorAll('[role="button"]')).filter(
        (card) =>
          card.getBoundingClientRect().left >= ledger &&
          ${SOLVE_LABEL}.test(card.getAttribute('aria-label') ?? ''),
      ).length === ${count};
    })()`);
  }

  const preferences = () => page.evaluate(`JSON.parse(window.localStorage.getItem('preferences'))`);

  it('stops a solve with the key pressed, which does nothing else on the desk', async () => {
    await open('/', DESK);
    await startWithSpace();
    await typeKey('Space');
    await waitForSolves(1);
    const plain = await deskSolves();

    for (const name of ['2', 'd', 'Backspace', 'Delete', ',', '.']) {
      await startWithSpace();
      await typeKey(name);
      // Saved, and the solve before it is as it was: no +2, no DNF, not deleted.
      await waitForSolves(plain.length + 1);
      const solves = await deskSolves();
      expect(solves, `stopped with ${name}`).toHaveLength(plain.length + 1);
      for (const label of solves) expect(label, `stopped with ${name}`).not.toMatch(/\+|DNF/);
      plain.unshift(solves[0]);
      // Neither column folded away.
      const { shelfCollapsed, ledgerCollapsed } = await preferences();
      expect({ shelfCollapsed, ledgerCollapsed }, `stopped with ${name}`).toEqual({
        shelfCollapsed: false,
        ledgerCollapsed: false,
      });
    }

    // The keys still act on the last solve once it has stopped.
    await typeKey('2');
    await page.waitFor(`(() => {
      const labels = Array.from(document.querySelectorAll('[role="button"]')).map(
        (card) => card.getAttribute('aria-label') ?? '',
      );
      return labels.some((label) => /^\\d+\\.\\d+\\+$/.test(label));
    })()`);
  }, 60_000);

  it('stops a solve on a phone with a tap that presses nothing under it', async () => {
    await open('/', PHONE, { touch: true });
    const stats = byLabel(ENGLISH.tabs.stats, 'tab');
    await waitUntilReachable(stats);
    const where = await centerOf(stats);

    await tap(await centerOf(TIMER_NUMBER), { touch: true, holdMs: 700 });
    expect(await waitUntilRunning(TIMER_NUMBER)).toBe(true);
    // Where the dock was before it faded away.
    await listen();
    await tap(where, { touch: true });
    await pause(600);
    const stopping = await heard();
    expect(await running(TIMER_NUMBER)).toBe(false);
    expect(await page.evaluate('window.location.pathname')).toBe('/');

    // And the dock works again for a tap of its own, once it is back.
    await waitUntilReachable(stats);
    await listen();
    await tap(where, { touch: true });
    await page.waitFor(`window.location.pathname === '/stats'`).catch(async (error) => {
      const tapped = (await heard()).join(', ');
      throw new Error(
        `${error.message}. The tap: ${tapped}. The one that stopped: ${stopping.join(', ')}`,
      );
    });
  }, 60_000);

  it('stops a training’s solve on a phone with a tap that doesn’t end the training', async () => {
    await openDrill('/drill?kind=pll&choice=all', PHONE, { touch: true });
    const close = byLabel(ENGLISH.common.close);
    const where = await centerOf(close);
    const before = await page.evaluate('document.body.innerText');

    await tap(await centerOf(DRILL_NUMBER), { touch: true, holdMs: 700 });
    expect(await waitUntilRunning(DRILL_NUMBER)).toBe(true);
    await tap(where, { touch: true });
    await pause(600);
    expect(await running(DRILL_NUMBER)).toBe(false);
    // Still training, on to the next case, with an End of its own now.
    expect(await page.evaluate('window.location.pathname')).toBe('/drill');
    await waitUntilReachable(byLabel(ENGLISH.training.end));
    expect(await page.evaluate('document.body.innerText')).not.toBe(before);
  }, 60_000);

  for (const touch of [false, true]) {
    it(`stops a solve on the desk with a ${touch ? 'touch' : 'click'} anywhere`, async () => {
      await open('/', DESK, { touch });
      const solves = (await deskSolves()).length;
      const practice = byLabel(ENGLISH.tabs.train, 'link');
      await waitUntilReachable(practice);
      const places = [
        await centerOf(practice),
        // The ledger, under its list, and the stage's bottom edge.
        { x: DESK.width - 60, y: DESK.height - 40 },
        { x: DESK.width / 2, y: DESK.height - 12 },
      ];

      for (const place of places) {
        await startWithSpace();
        await tap(place, { touch });
        await waitForSolves(solves + places.indexOf(place) + 1);
        expect(await running(TIMER_NUMBER)).toBe(false);
        // The link under the shelf's row wasn't followed.
        expect(await page.evaluate('window.location.pathname')).toBe('/');
      }
    }, 60_000);
  }

  it('lets no key act under the enlarged cube', async () => {
    await open('/', DESK);
    const before = (await deskSolves()).length;
    await startWithSpace();
    await typeKey('Space');
    // The solve just stopped is saved a moment later: read the list once it's there.
    await waitForSolves(before + 1);
    const solves = await deskSolves();
    const shown = await readNumber(TIMER_NUMBER);

    const enlarge = byLabel(ENGLISH.timer.enlargePreview);
    await tap(await centerOf(enlarge), { touch: false });
    const close = byLabel(ENGLISH.timer.closePreview);
    await waitUntilReachable(close);

    // Space would start a solve, out of sight, and save it.
    await key('Space', 'keyDown');
    await pause(700);
    await key('Space', 'keyUp');
    await pause(300);
    expect(await running(TIMER_NUMBER)).toBe(false);
    expect(await readNumber(TIMER_NUMBER)).toBe(shown);
    for (const name of ['2', 'd', 'Backspace', 'z']) await typeKey(name);
    await pause(300);
    expect(await deskSolves()).toEqual(solves);
    expect(
      await page.evaluate(`document.querySelector(${quote(byLabel(ENGLISH.zen.leave))})`),
    ).toBe(null);
    expect(await page.evaluate(`document.querySelector(${quote(close)}) !== null`)).toBe(true);
  }, 60_000);

  it('closes a menu on Training with Escape, and stays there', async () => {
    // A case trained, so its list has an order to choose.
    await openDrill('/drill?kind=oll&choice=all', DESK);
    await startWithSpace(DRILL_NUMBER);
    await typeKey('Space');
    await waitUntilReachable(byLabel(ENGLISH.training.end));

    const shortcuts = byLabel(ENGLISH.shortcuts.title);
    const order = `[role="combobox"][aria-label^=${quote(`${ENGLISH.training.order}, `)}]`;
    await open('/practice', DESK, { ready: shortcuts });
    // On the cases of the tab that opens first, OLL's.
    await waitUntilReachable(order);

    const menuOpen = `document.querySelector('[role="dialog"][aria-label=${quote(
      ENGLISH.shortcuts.title,
    )}]')?.getAttribute('aria-hidden') !== 'true'`;
    await tap(await centerOf(shortcuts), { touch: false });
    await page.waitFor(menuOpen);
    await typeKey('Escape');
    await page.waitFor(`!(${menuOpen})`);
    await pause(300);
    expect(await page.evaluate('window.location.pathname')).toBe('/practice');

    const choices = `document.querySelectorAll('[role="radiogroup"][aria-label=${quote(
      ENGLISH.training.order,
    )}] [role="radio"]').length`;
    await tap(await centerOf(order), { touch: false });
    await page.waitFor(`${choices} > 0`);
    await typeKey('Escape');
    await page.waitFor(`${choices} === 0`);
    await pause(300);
    expect(await page.evaluate('window.location.pathname')).toBe('/practice');

    // With nothing open, Escape still leaves Training for the timer.
    await typeKey('Escape');
    await page.waitFor(`window.location.pathname === '/'`);
  }, 60_000);
});
