# Werly Privacy Policy (Draft — Local-First Architecture)

Werly is designed as a **local-first** Chrome extension.

## Data Collected (User-Initiated Only)

When you explicitly click **Capture viewport**, Werly reads:
- The active tab's URL, title, viewport dimensions, device pixel ratio, and document dimensions.
- A **visible-viewport** PNG screenshot via `chrome.tabs.captureVisibleTab`.
- A bounded, normalized representation of visible DOM elements, bounding rectangles, safe asset URLs (`http`/`https`/relative), and selected computed CSS styles.

## Data Never Collected

Werly does **not** read, store, or transmit:
- Password fields or any form input, textarea, select, or `contenteditable` values.
- Cookies, session tokens, authentication headers, `localStorage`, or `sessionStorage`.
- Browser history or background tabs.
- Page JavaScript or event handlers.

## Storage & Deletion

- All snapshots and screenshot PNG blobs are stored locally inside your browser's **IndexedDB** (`werly_local_db`).
- You can permanently delete any snapshot (and its associated screenshot blob) from the **Library** tab with confirmation.

## Network Transmission

- Werly makes **no hidden network requests**, includes no analytics or telemetry, and embeds **no API keys**.

## Permissions Used

| Permission | Purpose |
| --- | --- |
| `sidePanel` *(Chromium)* | Opens and renders the Werly workspace inside the side panel (`sidebar_action` on Firefox). |
| `activeTab` | Grants temporary user-initiated access to the active tab. |
| `tabs` | Reads the active tab's title and URL when switching tabs while the side panel is open. |
| `scripting` | Runs the bounded DOM/style extractor only when you click Capture. |
| `host_permissions` (`<all_urls>`) | Required for screenshot capture and DOM extraction initiated from inside a persistent side panel. |
