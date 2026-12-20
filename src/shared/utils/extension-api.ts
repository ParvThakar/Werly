/**
 * Minimal cross-browser WebExtension API accessor.
 *
 * Prefers the standard Promise-based `browser` namespace when present
 * (e.g., Firefox, Safari, or polyfilled environments) and falls back to
 * `chrome` (Chrome, Microsoft Edge, Brave, Opera, Vivaldi, and other
 * Chromium-based browsers).
 */
export type ExtensionApi = typeof chrome & {
  sidebarAction?: {
    open: () => Promise<void>;
  };
};

export function getExtensionApi(): ExtensionApi | undefined {
  const g = globalThis as typeof globalThis & {
    browser?: ExtensionApi;
    chrome?: ExtensionApi;
  };

  if (g.browser?.runtime) {
    return g.browser;
  }
  if (g.chrome?.runtime) {
    return g.chrome;
  }

  // Fallback for environments or unit tests that expose a partial API stub.
  return g.browser ?? g.chrome;
}
