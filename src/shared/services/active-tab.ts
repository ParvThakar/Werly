import type { ActiveTabState } from "../types/tab";
import { getExtensionApi } from "../utils/extension-api";
import { isRestrictedUrl, parseDomain } from "../utils/url";

function hasTabsQueryApi(): boolean {
  const api = getExtensionApi();
  return typeof api?.tabs?.query === "function";
}

/**
 * Queries the currently active tab in the last focused browser window.
 *
 * Uses least-privilege behavior: when `activeTab` has not granted URL/title
 * access for the current tab, returns an explicit `unavailable` state rather
 * than fabricating or caching stale data.
 */
export async function getActiveTabInfo(): Promise<ActiveTabState> {
  const api = getExtensionApi();
  if (!hasTabsQueryApi() || !api) {
    return {
      status: "unavailable",
      reason:
        "Browser tab APIs are unavailable in this context. Open Werly inside the browser side panel to inspect the active tab.",
    };
  }

  try {
    let tabs = await api.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (!tabs[0]) {
      tabs = await api.tabs.query({
        active: true,
        currentWindow: true,
      });
    }
    const tab = tabs[0];

    if (!tab) {
      return {
        status: "unavailable",
        reason: "No active browser tab was found in the current window.",
      };
    }

    const rawUrl = typeof tab.url === "string" ? tab.url.trim() : "";
    const rawTitle = typeof tab.title === "string" ? tab.title.trim() : "";

    if (!rawUrl && !rawTitle) {
      return {
        status: "unavailable",
        reason:
          "Tab details are not exposed for this tab yet. Click the Werly toolbar icon on the page to grant activeTab access.",
      };
    }

    const url = rawUrl || "URL unavailable";
    const title = rawTitle || parseDomain(rawUrl) || "Untitled page";

    return {
      status: "available",
      tabId: tab.id,
      title,
      url,
      domain: rawUrl ? parseDomain(rawUrl) : null,
      isRestricted: rawUrl ? isRestrictedUrl(rawUrl) : true,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown browser error.";
    return {
      status: "unavailable",
      reason: `Could not read the active tab: ${message}`,
    };
  }
}

/**
 * Subscribes to active-tab switches and navigation updates so the side panel
 * refreshes when the browser emits tab events. Returns an unsubscribe callback.
 */
export function subscribeToActiveTabChanges(onChange: () => void): () => void {
  const api = getExtensionApi();
  if (!api?.tabs) {
    return () => {};
  }

  const handleActivated = () => {
    onChange();
  };

  const handleUpdated = (
    _tabId: number,
    changeInfo: chrome.tabs.TabChangeInfo,
    tab: chrome.tabs.Tab,
  ) => {
    if (!tab.active) {
      return;
    }
    if (
      changeInfo.status === "complete" ||
      typeof changeInfo.url === "string" ||
      typeof changeInfo.title === "string"
    ) {
      onChange();
    }
  };

  api.tabs.onActivated?.addListener(handleActivated);
  api.tabs.onUpdated?.addListener(handleUpdated);

  return () => {
    const currentApi = getExtensionApi();
    if (!currentApi?.tabs) {
      return;
    }
    currentApi.tabs.onActivated?.removeListener(handleActivated);
    currentApi.tabs.onUpdated?.removeListener(handleUpdated);
  };
}
