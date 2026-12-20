const RESTRICTED_PROTOCOLS = new Set([
  "chrome:",
  "chrome-extension:",
  "chrome-search:",
  "devtools:",
  "edge:",
  "brave:",
  "opera:",
  "vivaldi:",
  "arc:",
  "moz-extension:",
  "resource:",
  "about:",
  "view-source:",
  "data:",
  "javascript:",
]);

const RESTRICTED_HOSTS = new Set([
  "chrome.google.com",
  "chromewebstore.google.com",
  "microsoftedge.microsoft.com",
  "addons.mozilla.org",
]);

/**
 * Safely parses a URL string and returns its hostname (domain), or null if invalid.
 */
export function parseDomain(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

/**
 * Determines whether a URL belongs to a browser-owned or restricted page
 * that extensions typically cannot inspect or capture.
 */
export function isRestrictedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (RESTRICTED_PROTOCOLS.has(parsed.protocol)) {
      return true;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return true;
    }
    if (RESTRICTED_HOSTS.has(parsed.hostname)) {
      if (
        parsed.hostname === "chromewebstore.google.com" ||
        parsed.hostname === "addons.mozilla.org" ||
        parsed.pathname.startsWith("/webstore") ||
        parsed.pathname.startsWith("/addons")
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Formats a URL for compact display while retaining meaningful path context.
 */
export function formatDisplayUrl(rawUrl: string, maxLength = 96): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, maxLength - 1))}…`;
}
