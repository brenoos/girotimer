// Before the app's code, which the page names after this script. While a deploy
// reaches every part of Cloudflare's network, a page of the new version can ask
// for its code where only the old version is: the answer is a 404
// (public/_expo/404.html) and the page would stay blank. So it reloads, a little
// later each time, to a version that is whole by then.
//
// A reload alone may bring back the same failure: the browser keeps a file named
// by its content for a year, and a service worker keeps its copy across versions.
// So each time the file is asked for again past both (a page sent in its place
// by a deployment without the 404 pages, as on 17/12/2026, then goes away), and
// the service worker's copy is replaced by it. When the worker has no copy at
// all, the page it kept is another version's, and that is replaced instead. A
// page that came from a service worker also takes the newer version that waits
// to replace it: the app asks for that at a safe moment
// (src/ui/appUpdate.web.ts), which a page that never starts never reaches.
//
// After the last attempt the page says so, with a button that asks again and
// tries again (the app's words in src/i18n come with its code: these are
// written here).
// Until the app says it started (`giro:started`, from its root layout, whose
// file comes after the page: until then nothing in the app could catch a file
// that fails). After that a failing file is the app's (useReloadForMissingCode).
// A file, not an inline script: the CSP allows only those.
(function () {
  var KEY = 'giro.startAttempts';
  // Sent by the app once its root layout's code ran (announceStart in src/ui/appUpdate).
  var STARTED = 'giro:started';
  // How long the message waits for the app to give #root up (React empties it
  // when a file it waits for fails).
  var ROOT_WAITS = 50;
  var ROOT_WAIT_MS = 100;
  // The wait before each reload; after the last one the page says it didn't open.
  var WAITS_MS = [1000, 5000, 20000];
  // What is asked again is waited for this long at most before a reload.
  var REPAIR_MS = 10000;
  var WORDS = {
    'en-US': {
      title: 'Giro couldn’t open',
      body: 'Check your connection and try again.',
      action: 'Try again',
    },
    'pt-BR': {
      title: 'Não foi possível abrir o Giro',
      body: 'Verifique sua conexão e tente de novo.',
      action: 'Tentar de novo',
    },
  };
  var failed = false;
  var stopped = false;
  var reloading = false;
  /** The app said it started: from then on it handles a failing file itself. */
  var started = false;
  /** The address of the file that failed, asked for again by the button. */
  var failedSource = '';

  function reload() {
    // Never under an app that started (it takes a new version at its safe moment).
    if (reloading || started) return;
    reloading = true;
    location.reload();
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function attempts() {
    try {
      return Number(sessionStorage.getItem(KEY)) || 0;
    } catch (error) {
      // Storage blocked: without a count the reloads could never stop.
      return WAITS_MS.length;
    }
  }

  function count(attempt) {
    try {
      sessionStorage.setItem(KEY, String(attempt));
      return true;
    } catch (error) {
      return false;
    }
  }

  /** What the site answers now, past the service worker and the browser's copies. */
  function askAgain(address) {
    var separator = address.indexOf('?') === -1 ? '?' : '&';
    return fetch(address + separator + 'giro-fresh=' + Date.now(), { cache: 'no-store' });
  }

  /** The service worker's copies of an address (its precache keys carry a revision). */
  function keptCopies(pathname) {
    return caches.keys().then(function (names) {
      return Promise.all(
        names.map(function (name) {
          return caches.open(name).then(function (cache) {
            return cache.keys().then(function (requests) {
              return requests
                .filter(function (request) {
                  return new URL(request.url).pathname === pathname;
                })
                .map(function (request) {
                  return { cache: cache, request: request };
                });
            });
          });
        }),
      ).then(function (lists) {
        return [].concat.apply([], lists);
      });
    });
  }

  /**
   * Replaces the copies with the site's answer when it is what the address
   * holds. Otherwise code that can't run is dropped (the worker then asks the
   * site), and a page is kept: without it, nothing would say the app didn't open.
   */
  function replace(copies, address, type, dropOtherwise) {
    if (!copies.length) return undefined;
    return askAgain(address).then(function (response) {
      var kind = response.headers.get('Content-Type') || '';
      if (!response.ok || kind.indexOf(type) === -1) {
        if (!dropOtherwise) return undefined;
        return Promise.all(
          copies.map(function (copy) {
            return copy.cache.delete(copy.request);
          }),
        );
      }
      return response.blob().then(function (body) {
        return Promise.all(
          copies.map(function (copy) {
            // A response of its own: the one asked for carries another address.
            return copy.cache.put(
              copy.request,
              new Response(body, {
                status: response.status,
                statusText: response.statusText,
                headers: response.headers,
              }),
            );
          }),
        );
      });
    });
  }

  function repair(source) {
    var work = [fetch(source, { cache: 'reload' })];
    var serviceWorker = navigator.serviceWorker;
    if (window.caches && serviceWorker && serviceWorker.controller) {
      work.push(
        keptCopies(new URL(source).pathname).then(function (copies) {
          if (copies.length) return replace(copies, source, 'javascript', true);
          // The worker never had this file: the page it serves is another version's.
          return keptCopies('/index.html').then(function (pages) {
            return replace(pages, location.origin + '/', 'text/html', false);
          });
        }),
      );
    }
    return Promise.all(
      work.map(function (step) {
        return step.catch(function () {
          // Offline, or the site doesn't answer: the reload is all there is.
        });
      }),
    );
  }

  function activateWhenInstalled(worker) {
    function activate() {
      if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
    }
    worker.addEventListener('statechange', activate);
    activate();
  }

  function takeNewerVersion() {
    var serviceWorker = navigator.serviceWorker;
    // Only a page a service worker serves can be stuck in its copy.
    if (!serviceWorker || !serviceWorker.controller) return;
    serviceWorker.addEventListener('controllerchange', reload);
    serviceWorker
      .getRegistration()
      .then(function (registration) {
        if (!registration) return undefined;
        var waiting = registration.waiting || registration.installing;
        if (waiting) return activateWhenInstalled(waiting);
        return registration.update().then(function () {
          var found = registration.waiting || registration.installing;
          if (found) activateWhenInstalled(found);
        });
      })
      .catch(function () {
        // Offline, or no newer version.
      });
  }

  function language() {
    try {
      var saved = JSON.parse(localStorage.getItem('preferences') || '{}').language;
      if (WORDS[saved]) return saved;
    } catch (error) {
      // Storage blocked or unreadable: the device's.
    }
    return /^pt\b/i.test(navigator.language || '') ? 'pt-BR' : 'en-US';
  }

  /** Asks for the file again past every copy, then reloads. */
  function tryAgain() {
    if (!window.Promise || !window.fetch) return reload();
    Promise.race([repair(failedSource), delay(REPAIR_MS)]).then(reload, reload);
  }

  /** In place of the app, drawn as FailureScreen is (index.html has the styles). */
  function sayItDidNotOpen(waitsLeft) {
    var root = document.getElementById('root');
    if (!root || root.querySelector('.giro-stalled')) return;
    if (root.firstChild) {
      var left = waitsLeft === undefined ? ROOT_WAITS : waitsLeft;
      if (left > 0) {
        setTimeout(function () {
          sayItDidNotOpen(left - 1);
        }, ROOT_WAIT_MS);
      }
      return;
    }
    var words = WORDS[language()];
    var box = document.createElement('div');
    box.className = 'giro-stalled';
    box.setAttribute('role', 'alert');
    var title = document.createElement('p');
    title.className = 'giro-stalled-title';
    title.textContent = words.title;
    var body = document.createElement('p');
    body.className = 'giro-stalled-body';
    body.textContent = words.body;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'giro-stalled-action';
    button.textContent = words.action;
    button.addEventListener('click', tryAgain);
    box.appendChild(title);
    box.appendChild(body);
    box.appendChild(button);
    root.appendChild(box);
  }

  function onError(event) {
    var element = event.target;
    if (failed || !element || element.tagName !== 'SCRIPT') return;
    var source = String(element.src);
    if (source.indexOf(location.origin + '/_expo/') !== 0) return;
    failed = true;
    failedSource = source;
    // A browser this old can't run the app either.
    stopped = !window.Promise || !window.fetch;
    if (stopped) return;
    var attempt = attempts();
    var again = attempt < WAITS_MS.length && count(attempt + 1);
    var repaired = Promise.race([repair(source), delay(REPAIR_MS)]);
    // Also after the last attempt: a newer version may finish installing later.
    // Only once the repair's requests are over: Chrome hands over by stopping
    // the old worker, a request that reaches it then starts it again, and the
    // newer version waits for it to sit idle, 30 s, with the page blank.
    repaired.then(takeNewerVersion, takeNewerVersion);
    if (!again) {
      stopped = true;
      // After the page is ready (the root layout's file), nothing else would say it.
      if (document.readyState !== 'loading') sayItDidNotOpen();
      return;
    }
    Promise.all([repaired, delay(WAITS_MS[attempt])]).then(reload, reload);
  }

  function onStarted() {
    started = true;
    window.removeEventListener('error', onError, true);
    window.removeEventListener(STARTED, onStarted);
    try {
      sessionStorage.removeItem(KEY);
    } catch (error) {
      // Nothing was counted.
    }
  }

  // A file that doesn't load fires its error on the element, without bubbling.
  window.addEventListener('error', onError, true);
  window.addEventListener(STARTED, onStarted);
  // The scripts the page names (all deferred) have run before this event.
  document.addEventListener('DOMContentLoaded', function () {
    if (stopped) sayItDidNotOpen();
  });
})();
