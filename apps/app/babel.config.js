module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Bundled as strings: Drizzle's migrations (.sql), and the license and
    // third-party notices the About screen shows (LICENSE, .txt).
    // metro.config.js makes Metro's cache depend on what these files say.
    plugins: [['inline-import', { extensions: ['.sql', '.txt', '/LICENSE'] }]],
  };
};
