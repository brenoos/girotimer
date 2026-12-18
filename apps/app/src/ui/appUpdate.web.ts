import { useEffect, useState } from 'react';

import { canUpdate, isMissingCode, mayReload } from '@/core/update';
import { settled, suspectLoss } from '@/db/guard';
import { useOpening } from '@/state/opening';

import { hasLayer } from './components/layers';

/**
 * Offline support and new versions on web (see src/core/update.ts for when).
 *
 * The service worker (workbox-config.js) keeps each version's files. A new
 * one installs and waits; this page keeps its own version and its own files,
 * screens loaded later included. At a safe moment the page asks the new one
 * to take over and reloads. Taking over replaces the files for every tab of
 * the app, so another tab, told by `controllerchange`, reloads at its own safe
 * moment; until then, a screen it opens may be missing (see
 * `useReloadForMissingCode`).
 *
 * A version found while the app is still opening (`useOpening`'s `ended`
 * not yet set, often one installed on an earlier visit) is taken at once,
 * page in sight, as soon as the database is quiet, unless someone touches or
 * types first.
 *
 * Off on localhost and 127.0.0.1, so development never serves stale code;
 * a `*.localhost` name turns it on to test an export.
 */

/** How often a waiting version looks for its moment. */
const LOOK_MS = 1_000;
/** How often a page left open asks the server for a new version. */
const CHECK_MS = 60 * 60 * 1_000;
const RELOADED_KEY = 'giro.reloadedForMissingCode';

let started = false;
let registration: ServiceWorkerRegistration | null = null;
/** A new version is installed and waits for this page. */
let waiting = false;
/** A new version took over; this page still runs the old one. */
let replaced = false;
/** This page asked the new version to take over, at a safe moment. */
let asked = false;
let navigated = false;
let currentPathname = '/';
/** Someone touched, clicked or typed since the page loaded. */
let touched = false;
/** The new version was found while the opening was still on screen. */
let foundOpening = false;

function enabled(): boolean {
  return (
    !__DEV__ &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
  );
}

function look() {
  if (!waiting && !replaced) return;
  const moment = {
    settled: settled(),
    layerOpen: hasLayer(),
    pathname: currentPathname,
    hidden: document.visibilityState === 'hidden',
    navigated,
    opening: foundOpening && !touched,
  };
  if (!canUpdate(moment)) return;
  if (replaced) {
    window.location.reload();
    return;
  }
  const next = registration?.waiting;
  if (!next) return;
  asked = true;
  next.postMessage({ type: 'SKIP_WAITING' });
}

/** A version newer than this page's appeared: from now on, look for the moment. */
function found() {
  navigated = false;
  foundOpening = !touched && !useOpening.getState().ended;
  look();
}

async function start() {
  const { serviceWorker } = navigator;
  // The first visit: the worker that installs takes this page over at once
  // (clientsClaim), with this page's own version. Nothing to reload.
  let claimed = serviceWorker.controller !== null;
  serviceWorker.addEventListener('controllerchange', () => {
    // No worker at all: it was taken away with the site's storage (or by
    // hand), and no new version came. Reloading would lose the copy of the
    // database the page keeps for that case.
    if (serviceWorker.controller === null) {
      suspectLoss();
      return;
    }
    if (!claimed) {
      claimed = true;
      return;
    }
    replaced = true;
    // Asked here: the moment is now, if it still is. Taken by another tab:
    // this one waits for a moment of its own.
    if (asked) look();
    else found();
  });

  registration = await serviceWorker.register('/sw.js');
  const current = registration;
  const installed = () => {
    if (current.waiting && serviceWorker.controller && !waiting) {
      waiting = true;
      found();
    }
  };
  installed();
  current.addEventListener('updatefound', () => {
    const installing = current.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') installed();
    });
  });

  setInterval(look, LOOK_MS);
  document.addEventListener('visibilitychange', look);
  setInterval(() => {
    current
      .update()
      .catch((error: unknown) => console.warn('Looking for a new version failed:', error));
  }, CHECK_MS);
}

/** Registers the service worker once, and tells it where the person is. */
export function useAppUpdate(pathname: string): void {
  useEffect(() => {
    if (currentPathname !== pathname) navigated = true;
    currentPathname = pathname;
    look();
  }, [pathname]);

  useEffect(() => {
    if (started || !enabled()) return;
    started = true;
    // The first touch or key ends the opening's chance to take a new version in sight.
    const touch = () => {
      touched = true;
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('keydown', touch, true);
    };
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    const go = () => {
      start().catch((error: unknown) => console.warn('The service worker failed:', error));
    };
    // After the page's own files, which come first.
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  }, []);
}

function lastReload(): number | null {
  try {
    const value = Number(sessionStorage.getItem(RELOADED_KEY));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * The root layout's code ran, so its ErrorBoundary will catch a screen whose
 * file is gone (`useReloadForMissingCode`). Until now public/missing-code.js
 * handled a file of the app that failed to load, the root layout's own
 * included (loaded after the page, and nothing in the app could catch it); it
 * stops listening and forgets its attempts.
 */
export function announceStart(): void {
  window.dispatchEvent(new Event('giro:started'));
}

/**
 * A screen broke because its file is gone: the page runs a version the server
 * no longer has (no service worker, or another tab took the new one). The
 * page reloads into the new version, once; true while it does.
 */
export function useReloadForMissingCode(error: Error): boolean {
  const [reloading] = useState(() => isMissingCode(error) && mayReload(lastReload(), Date.now()));
  useEffect(() => {
    if (!reloading) return;
    console.warn('A screen of another version of the app is gone; loading the new one.', error);
    try {
      sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    } catch {
      // Without a note the pause can't be kept; the reload still helps.
    }
    // The screen is gone already; only what is being written is waited for.
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (!settled() && Date.now() - startedAt < 3_000) return;
      clearInterval(timer);
      window.location.reload();
    }, 200);
    return () => clearInterval(timer);
  }, [reloading, error]);
  return reloading;
}
