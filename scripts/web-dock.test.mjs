import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { openBrowser, readTranslations } from './web-browser.mjs';

const ENGLISH_TRANSLATIONS = readTranslations('en-US');
const PORTUGUESE_TRANSLATIONS = readTranslations('pt-BR');

const ROUTES = ['/', '/history', '/stats', '/practice'];
const VIEWPORT_WIDTHS = [320, 360, 390, 430];
const LANGUAGES = ['en-US', 'pt-BR'];
const THEMES = ['light', 'dark'];

const TAB_LABELS = {
  'en-US': [
    ENGLISH_TRANSLATIONS.tabs.timer,
    ENGLISH_TRANSLATIONS.tabs.times,
    ENGLISH_TRANSLATIONS.tabs.stats,
    ENGLISH_TRANSLATIONS.tabs.train,
  ],
  'pt-BR': [
    PORTUGUESE_TRANSLATIONS.tabs.timer,
    PORTUGUESE_TRANSLATIONS.tabs.times,
    PORTUGUESE_TRANSLATIONS.tabs.stats,
    PORTUGUESE_TRANSLATIONS.tabs.train,
  ],
};

const READ_LAYOUT_EXPRESSION = `(() => {
  function readVisibleLabel(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let current = node.parentElement;
        while (current && current !== element) {
          if (current.getAttribute('aria-hidden') === 'true') {
            return NodeFilter.FILTER_REJECT;
          }
          current = current.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let text = '';
    let currentNode = walker.nextNode();
    while (currentNode) {
      text += currentNode.textContent ?? '';
      currentNode = walker.nextNode();
    }
    return text.trim();
  }

  const scrollingElement = document.scrollingElement;
  const tablist = document.querySelector('[role="tablist"]');
  const tabElements = Array.from(document.querySelectorAll('[role="tab"]'));
  const dockBounds = tablist ? tablist.getBoundingClientRect() : null;
  return {
    pathname: window.location.pathname,
    scrollWidth: scrollingElement ? scrollingElement.scrollWidth : 0,
    clientWidth: scrollingElement ? scrollingElement.clientWidth : 0,
    dock: dockBounds
      ? {
          left: dockBounds.left,
          right: dockBounds.right,
          width: dockBounds.width,
          height: dockBounds.height,
        }
      : null,
    tabs: tabElements.map((tabElement) => {
      const bounds = tabElement.getBoundingClientRect();
      return {
        left: bounds.left,
        right: bounds.right,
        top: bounds.top,
        bottom: bounds.bottom,
        width: bounds.width,
        height: bounds.height,
        ariaLabel: tabElement.getAttribute('aria-label') ?? '',
        selected: tabElement.getAttribute('aria-selected') === 'true',
        visibleLabel: readVisibleLabel(tabElement),
      };
    }),
  };
})()`;

describe('web dock responsive layout', () => {
  let browser;
  let pageClient;
  let origin;

  beforeAll(async () => {
    browser = await openBrowser(inject('webExport'));
    pageClient = browser.page;
    origin = browser.origin;
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  }, 30_000);

  async function openWithPreferences(language, theme) {
    await pageClient.send('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const bootstrapScript = await pageClient.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.localStorage.setItem('preferences', ${JSON.stringify(
        JSON.stringify({ language, theme }),
      )});`,
    });
    const loadEvent = pageClient.waitForEvent('Page.loadEventFired', 20_000);
    await pageClient.send('Page.navigate', { url: `${origin}/` });
    await loadEvent;
    await pageClient.waitFor(
      `document.fonts.ready.then(() => {
        const tabs = document.querySelectorAll('[role="tab"]');
        return (
          tabs.length === 4 &&
          tabs[2].getAttribute('aria-label') === ${JSON.stringify(TAB_LABELS[language][2])} &&
          document.documentElement.style.colorScheme === ${JSON.stringify(theme)}
        );
      })`,
      20_000,
    );
    await pageClient.send('Page.removeScriptToEvaluateOnNewDocument', {
      identifier: bootstrapScript.identifier,
    });
    await pageClient.waitFrames(3);
  }

  async function selectTab(tabIndex, expectedPath) {
    // Until the opening is over it covers the app and takes every click.
    await pageClient.waitFor(`(() => {
      const tab = document.querySelectorAll('[role="tab"]')[${tabIndex}];
      if (!tab) return false;
      const bounds = tab.getBoundingClientRect();
      return tab.contains(
        document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2),
      );
    })()`);
    const tabBounds = await pageClient.evaluate(`(() => {
      const tab = document.querySelectorAll('[role="tab"]')[${tabIndex}];
      if (!tab) return null;
      const bounds = tab.getBoundingClientRect();
      return {
        selected: tab.getAttribute('aria-selected') === 'true',
        centerX: bounds.left + bounds.width / 2,
        centerY: bounds.top + bounds.height / 2,
      };
    })()`);

    expect(tabBounds, `tab ${tabIndex} should exist`).not.toBeNull();
    if (!tabBounds.selected) {
      // Send mouseMoved first so Icon tone changes never swallow the scripted click.
      await pageClient.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: tabBounds.centerX,
        y: tabBounds.centerY,
      });
      await pageClient.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: tabBounds.centerX,
        y: tabBounds.centerY,
        button: 'left',
        clickCount: 1,
      });
      await pageClient.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: tabBounds.centerX,
        y: tabBounds.centerY,
        button: 'left',
        clickCount: 1,
      });
    }

    await pageClient.waitFor(
      `window.location.pathname === ${JSON.stringify(expectedPath)} && document.querySelectorAll('[role="tab"]')[${tabIndex}]?.getAttribute('aria-selected') === 'true'`,
    );
    await pageClient.waitFrames(3);
  }

  it('has zero horizontal scroll across all 4 screens at 320, 360, 390 and 430 px in en-US and pt-BR, light and dark', async () => {
    for (const language of LANGUAGES) {
      for (const theme of THEMES) {
        await openWithPreferences(language, theme);

        for (const viewportWidth of VIEWPORT_WIDTHS) {
          await pageClient.send('Emulation.setDeviceMetricsOverride', {
            width: viewportWidth,
            height: 640,
            deviceScaleFactor: 2,
            mobile: true,
          });
          await pageClient.waitFrames(3);

          for (let tabIndex = 0; tabIndex < ROUTES.length; tabIndex += 1) {
            const route = ROUTES[tabIndex];
            await selectTab(tabIndex, route);

            const measurement = await pageClient.evaluate(READ_LAYOUT_EXPRESSION);
            const context = `${language} ${theme} ${viewportWidth}px ${route}`;

            expect(measurement.pathname, context).toBe(route);
            expect(measurement.clientWidth, context).toBe(viewportWidth);
            expect(measurement.scrollWidth, context).toBeLessThanOrEqual(measurement.clientWidth);
            expect(measurement.dock, context).not.toBeNull();
            expect(measurement.dock.width, context).toBeLessThanOrEqual(viewportWidth - 24 + 0.5);
            expect(measurement.dock.left, context).toBeGreaterThanOrEqual(11.5);
            expect(measurement.dock.right, context).toBeLessThanOrEqual(viewportWidth - 11.5);
            expect(measurement.tabs, context).toHaveLength(4);

            for (let index = 0; index < measurement.tabs.length; index += 1) {
              const tab = measurement.tabs[index];
              expect(tab.width, `${context} tab ${index} width`).toBeGreaterThanOrEqual(44);
              expect(tab.height, `${context} tab ${index} height`).toBeGreaterThanOrEqual(44);
              expect(tab.ariaLabel, `${context} tab ${index} aria-label`).toBe(
                TAB_LABELS[language][index],
              );
            }

            const activeTab = measurement.tabs[tabIndex];
            expect(activeTab.selected, context).toBe(true);

            // Only the longest label (pt-BR Stats) leaves no room for itself, and only at 320 px.
            const labelFits = !(
              language === 'pt-BR' &&
              viewportWidth === 320 &&
              route === '/stats'
            );
            expect(activeTab.visibleLabel, context).toBe(
              labelFits ? TAB_LABELS[language][tabIndex] : '',
            );
          }
        }
      }
    }
  }, 120_000);

  it('keeps tooltips unclipped (including active icon-only tabs) and preserves the 44 px floor in stage 2', async () => {
    await openWithPreferences('pt-BR', 'dark');

    // At 320 px, Estatísticas is active and icon-only; hovering Timer, Estatísticas and Treino must show unclipped tooltips.
    await selectTab(2, '/stats');
    for (const hoveredIndex of [0, 2, 3]) {
      const target = await pageClient.evaluate(`(() => {
        const tab = document.querySelectorAll('[role="tab"]')[${hoveredIndex}];
        const bounds = tab.getBoundingClientRect();
        return { centerX: bounds.left + bounds.width / 2, centerY: bounds.top + bounds.height / 2 };
      })()`);

      await pageClient.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: target.centerX,
        y: target.centerY,
      });

      const tooltipBounds = await pageClient.waitFor(
        `(() => {
          const tab = document.querySelectorAll('[role="tab"]')[${hoveredIndex}];
          const anchor = tab?.querySelector('[aria-hidden="true"]');
          const bubble = anchor?.firstElementChild;
          if (!bubble) return false;
          const style = window.getComputedStyle(bubble);
          if (Number(style.opacity) < 0.99) return false;
          const bounds = bubble.getBoundingClientRect();
          return {
            left: bounds.left,
            right: bounds.right,
            width: bounds.width,
            text: bubble.textContent?.trim() ?? '',
            scrollWidth: document.scrollingElement.scrollWidth,
            clientWidth: document.scrollingElement.clientWidth,
          };
        })()`,
        5_000,
      );

      expect(tooltipBounds.text, `tooltip on tab ${hoveredIndex}`).toBe(
        TAB_LABELS['pt-BR'][hoveredIndex],
      );
      expect(tooltipBounds.left, `tooltip left on tab ${hoveredIndex}`).toBeGreaterThanOrEqual(0);
      expect(tooltipBounds.right, `tooltip right on tab ${hoveredIndex}`).toBeLessThanOrEqual(320);
      expect(tooltipBounds.scrollWidth).toBeLessThanOrEqual(tooltipBounds.clientWidth);
    }

    // Move pointer away and verify keyboard focus (:focus-visible) exposes the tooltip without clipping.
    await pageClient.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: 1,
      y: 1,
    });
    await pageClient.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
      nativeVirtualKeyCode: 9,
    });
    await pageClient.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
      nativeVirtualKeyCode: 9,
    });
    await pageClient.evaluate(`document.querySelectorAll('[role="tab"]')[3]?.focus()`);
    const focusedTooltipBounds = await pageClient.waitFor(
      `(() => {
        const tab = document.querySelectorAll('[role="tab"]')[3];
        const anchor = tab?.querySelector('[aria-hidden="true"]');
        const bubble = anchor?.firstElementChild;
        if (!bubble) return false;
        const style = window.getComputedStyle(bubble);
        if (Number(style.opacity) < 0.99) return false;
        const bounds = bubble.getBoundingClientRect();
        return {
          left: bounds.left,
          right: bounds.right,
          text: bubble.textContent?.trim() ?? '',
          scrollWidth: document.scrollingElement.scrollWidth,
          clientWidth: document.scrollingElement.clientWidth,
        };
      })()`,
      5_000,
    );
    expect(focusedTooltipBounds.text).toBe(TAB_LABELS['pt-BR'][3]);
    expect(focusedTooltipBounds.left).toBeGreaterThanOrEqual(0);
    expect(focusedTooltipBounds.right).toBeLessThanOrEqual(320);
    expect(focusedTooltipBounds.scrollWidth).toBeLessThanOrEqual(focusedTooltipBounds.clientWidth);
    await pageClient.evaluate(`document.activeElement?.blur?.()`);

    // Check the stage 2 floor at 202 px: narrower than any screen, so only the dock is measured.
    await pageClient.send('Emulation.setDeviceMetricsOverride', {
      width: 202,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await pageClient.waitFrames(3);

    const stageTwoMeasurement = await pageClient.evaluate(READ_LAYOUT_EXPRESSION);
    expect(stageTwoMeasurement.dock.width).toBeLessThanOrEqual(178.5);
    expect(stageTwoMeasurement.tabs).toHaveLength(4);
    for (let index = 0; index < stageTwoMeasurement.tabs.length; index += 1) {
      expect(stageTwoMeasurement.tabs[index].width, `stage 2 tab ${index}`).toBeGreaterThanOrEqual(
        44,
      );
      expect(stageTwoMeasurement.tabs[index].height, `stage 2 tab ${index}`).toBeGreaterThanOrEqual(
        44,
      );
    }
  }, 60_000);

  it('sends /sessions to the timer on a phone, opened there or narrowed from the desk', async () => {
    await openWithPreferences('en-US', 'light');
    const onTheTimer = `(() => {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      return (
        window.location.pathname === '/' &&
        tabs.length === 4 &&
        tabs[0].getAttribute('aria-label') === ${JSON.stringify(TAB_LABELS['en-US'][0])} &&
        tabs[0].getAttribute('aria-selected') === 'true'
      );
    })()`;
    const openSessions = async (width) => {
      await pageClient.send('Emulation.setDeviceMetricsOverride', {
        width,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const loadEvent = pageClient.waitForEvent('Page.loadEventFired', 20_000);
      await pageClient.send('Page.navigate', { url: `${origin}/sessions` });
      await loadEvent;
    };

    await openSessions(390);
    await pageClient.waitFor(onTheTimer, 20_000);

    // The desk without a shelf keeps the address, for its Sessions panel.
    await openSessions(1000);
    await pageClient.waitFor(
      `document.querySelector('[role="radiogroup"]') !== null && document.title.includes(${JSON.stringify(ENGLISH_TRANSLATIONS.tabs.sessions)})`,
      20_000,
    );
    expect(await pageClient.evaluate('window.location.pathname')).toBe('/sessions');

    await pageClient.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await pageClient.waitFor(onTheTimer, 20_000);
  }, 90_000);
});
