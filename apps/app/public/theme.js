// Before the first paint: the theme chosen in the app, when it isn't the
// system's, so the page doesn't start in the other one (see index.html, and
// src/ui/ThemeSync.tsx, which keeps it in step). A file, not an inline script:
// the CSP allows only those.
(function () {
  try {
    var theme = JSON.parse(localStorage.getItem('preferences') || '{}').theme;
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch (error) {
    // Storage blocked or unreadable: the system's theme.
  }
})();
