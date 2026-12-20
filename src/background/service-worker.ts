import { getExtensionApi } from "../shared/utils/extension-api";

/**
 * Werly MV3 background script (cross-browser).
 *
 * - Chromium browsers (Chrome, Edge, Brave, etc.): configures `sidePanel`
 *   so clicking the toolbar action opens the side panel.
 * - Firefox: opens `sidebarAction` on toolbar action click.
 *
 * Keep this script stateless and resilient to suspension/restart.
 */

function configureSidePanelBehavior(): void {
  const api = getExtensionApi();
  if (!api) {
    return;
  }

  if (api.sidePanel?.setPanelBehavior) {
    api.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((error: unknown) => {
        console.error("[Werly] Failed to configure side panel behavior:", error);
      });
  }
}

const api = getExtensionApi();

if (api?.runtime?.onInstalled) {
  api.runtime.onInstalled.addListener(() => {
    configureSidePanelBehavior();
  });
}

// Firefox MV3 uses sidebarAction.open() in response to an action click gesture.
if (api?.action?.onClicked && !api.sidePanel?.setPanelBehavior) {
  api.action.onClicked.addListener(() => {
    if (api.sidebarAction?.open) {
      api.sidebarAction.open().catch((error: unknown) => {
        console.error("[Werly] Failed to open sidebar panel:", error);
      });
    }
  });
}

configureSidePanelBehavior();
