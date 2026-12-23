# Werly

> **Understand websites. Track their evolution. Build with context.**

Werly is a local-first Chrome extension (Manifest V3) with a React side panel for capturing rendered websites, tracking their visual and structural evolution over time, extracting design systems and wireframes, and exporting context packages for AI coding agents.

See [WERLY_PROJECT_GUIDE.md](./WERLY_PROJECT_GUIDE.md) for the full specification, [PRIVACY.md](./PRIVACY.md) for the privacy model, and [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md) for release verification status.

## Implemented Features

1. **Extension Foundation & Side Panel** — Manifest V3 (`sidePanel`, `activeTab`, `scripting`, `tabs`, `host_permissions: ["<all_urls>"]`), stateless service worker, dark-neutral responsive side-panel shell.
2. **Website Capture Engine** — Visible-viewport PNG screenshots, bounded privacy-safe DOM & computed style extraction (`800` elements, depth `24`), runtime `Snapshot` validation, partial-capture warnings.
3. **IndexedDB & Website Library** — Versioned IndexedDB (`werly_local_db`), binary `Blob` screenshot storage, domain grouping, search, sort, detail inspection, and confirmed deletion (cleans up snapshot + Blob atomically).
4. **Website Version Comparison** — Multi-signal element matching with confidence/ambiguity scoring, `added`/`removed`/`modified`/`moved`/`resized` diffing, pixel-level diff with noise threshold, **Side-by-side / Overlay / Visual diff** modes, highlight overlay, and viewport compatibility warnings.
5. **Design Extraction & Wireframes** — Repeated design tokens (one-offs excluded), explicit `observed` / `normalized` / `inferred` provenance, repeated pattern detection, interactive SVG wireframe with zoom, and selected-element inspector.
6. **AI Agent Handoff & Export** — Deterministic zero-dependency PKZIP export for **Create from Design Reference** and **Update Existing Project** (`README.md`, `design.md`, `tokens.json`, `structure.json`, `wireframe.svg`, `assets.json`, `changes.json` when applicable, `implementation-prompt.md`, and PNG screenshots).
7. **QA, Privacy & Release Readiness** — Unit test suite, manifest/privacy audit, [PRIVACY.md](./PRIVACY.md), and [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md).

## Prerequisites

- Node.js 20+ (built with Node `v24.19.0`)
- npm 10+
- **Supported browsers:**
  - Google Chrome **116+**
  - Microsoft Edge **116+**
  - Brave, Opera, Vivaldi, and other Chromium **116+** browsers
  - Mozilla Firefox **128+**

## Commands

```powershell
npm install            # Install dependencies
npm run dev            # Watch build into dist/ (Chromium)
npm run build          # Production build into dist/ (Chrome, Edge, Brave, Chromium)
npm run build:firefox  # Production build into dist-firefox/ (Firefox MV3)
npm run typecheck      # TypeScript strict check
npm run lint           # ESLint check
npm test               # Vitest unit & privacy audit suite
```

## Loading in Browsers

### Chrome, Microsoft Edge, Brave, and other Chromium browsers
1. Run `npm run build`.
2. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `Werly/dist`.
5. Open a normal `http://` or `https://` website and click the **Werly** toolbar icon.

### Mozilla Firefox (128+)
1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…**.
4. Select `Werly/dist-firefox/manifest.json`.
5. Open a normal `http://` or `https://` website and click the **Werly** toolbar icon (or toggle the Werly sidebar).

## Permissions & Privacy

- `sidePanel` *(Chromium only)* — renders Werly in the browser side panel (`sidebar_action` on Firefox).
- `activeTab` — temporary user-initiated access to the active tab.
- `tabs` — reads the active tab's title/URL as you switch tabs while the side panel is open.
- `scripting` — runs the bounded DOM/style extractor only when you click Capture.
- `host_permissions: ["<all_urls>"]` — required by browsers for screenshot capture and DOM extraction initiated from inside a persistent side panel.

## Known Limitations

- Captures cover the **visible viewport only** (no full-page stitching).
- Extraction is bounded (`800` elements, depth `24`, `240` chars per text node); truncated pages are marked **Partial**.
- Cross-origin iframes and `<canvas>` internals cannot be structurally extracted.
- Inferred roles (`hero`, `card`, `card-group`) are layout hypotheses, not recovered source component names.
- Optional AI analysis requires an external user-provided backend proxy and is disabled by default.
