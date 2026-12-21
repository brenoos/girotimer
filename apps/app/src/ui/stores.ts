/**
 * Giro's store pages, each filled in once its app is published. A link
 * without a URL isn't shown.
 */
export const STORE_URLS: { appStore: string | null; googlePlay: string | null } = {
  // Without a country: Apple opens the visitor's own store.
  appStore: 'https://apps.apple.com/app/id6847766380',
  googlePlay: null,
};
