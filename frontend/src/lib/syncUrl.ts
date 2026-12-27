let wanted: string | null = null;

/** Shows `url` in the address bar and remembers it for restoreUrl. */
export function syncUrl(url: string) {
  wanted = url;
  restoreUrl();
}

/**
 * Entries under a bottom sheet still hold the URL from before it opened.
 * After moving to one, write the current URL over it.
 */
export function restoreUrl() {
  if (wanted === null) return;
  const { pathname, search, hash } = window.location;
  // Keep the entry's state: it marks which sheet level the entry belongs to.
  if (wanted !== `${pathname}${search}${hash}`) window.history.replaceState(window.history.state, "", wanted);
}

/** The page that owned the URL is gone: stop restoring it. */
export function releaseUrl() {
  wanted = null;
}
