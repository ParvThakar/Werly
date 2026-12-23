# Werly — Store Packaging Guide (Chrome Web Store & Microsoft Edge Add-ons)

This guide documents how to build, validate, and package Werly into a clean, store-ready Manifest V3 ZIP archive for **Chrome Web Store** and **Microsoft Edge Add-ons**.

> **Important:** The same Chromium MV3 ZIP archive (`release/werly-v1.0.0-store.zip`) is used for both Chrome Web Store and Microsoft Edge Add-ons.

---

## 1. Prerequisites

- Node.js 20+
- npm 10+
- Clean production build dependencies installed (`npm install`)

## 2. Pre-Package Verification Checks

Run all quality checks before generating the release archive:

```powershell
npm run typecheck
npm run lint
npm test
```

## 3. Build & Generate the Store ZIP

Run the automated production build and packaging script:

```powershell
npm run package:store
```

This runs:
1. `npm run build` — cleans and compiles `dist/` via Vite with minified production assets and no source maps.
2. `node scripts/package-store.mjs` — validates `dist/` and writes a deterministic ZIP archive with **forward-slash (`/`) paths** and `manifest.json` directly at the ZIP root:
   - Output file: `release/werly-v<version>-store.zip` (e.g. `release/werly-v1.0.0-store.zip`)

### What `scripts/package-store.mjs` Verifies

- `dist/manifest.json` exists at the root and is valid **Manifest V3**.
- `manifest.json` `version` matches `package.json` `version`.
- `name` (≤ 75 chars) and `description` (≤ 132 chars) satisfy store limits.
- No `action.default_popup` conflict with the side panel.
- All icons declared in `manifest.json` (`icons` and `action.default_icon`, including required `16`, `48`, and `128` PNGs) exist in `dist/`.
- `side_panel.default_path` (`sidepanel.html`) and every script/stylesheet referenced inside it exist in `dist/`.
- `background.service_worker` (`background/service-worker.js`) and all relative ES module imports resolve inside `dist/`.
- No development-only files (`.map`, `.ts`, `.tsx`, test files, `.log`, `.DS_Store`, `Thumbs.db`, `.env`, `node_modules`, `.git`).

### Expected ZIP Root Layout

```text
werly-v1.0.0-store.zip
├── manifest.json
├── sidepanel.html
├── assets/
│   ├── extension-api-<hash>.js
│   ├── sidepanel-<hash>.js
│   └── sidepanel-<hash>.css
├── background/
│   └── service-worker.js
└── icons/
    ├── icon-16.png
    ├── icon-32.png
    ├── icon-48.png
    └── icon-128.png
```

---

## 4. Verify the Generated ZIP

Inspect the contents of `release/werly-v1.0.0-store.zip` in PowerShell:

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead("release\werly-v1.0.0-store.zip")
$zip.Entries | Select-Object FullName, Length, CompressedLength | Format-Table -AutoSize
$zip.Dispose()
```

Confirm:
- `manifest.json` is at the root (NOT inside a `dist/` subfolder).
- All paths use `/` separators.
- Only production runtime files are present.

---

## 5. Chrome Web Store Submission Checklist

1. Sign in to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Click **New Item** and upload `release/werly-v1.0.0-store.zip`.
3. **Store Listing:**
   - Name: `Werly`
   - Summary: `Understand websites. Track their evolution. Build with context.`
   - Upload store icon (`128×128` PNG — `public/icons/icon-128.png`).
   - Add screenshots (`1280×800` or `640×400` PNG) showing Capture, Library, Compare, Design, and Export views.
4. **Privacy Practices Tab:**
   - **Single purpose description:** Capture visible web pages locally in a side panel, compare saved versions, extract design systems/wireframes, and export local context packages for development.
   - **Permission justifications** (reviewers closely inspect `<all_urls>` and `tabs`):
     - `sidePanel`: Renders the Werly workspace in the browser side panel when the user clicks the toolbar icon.
     - `activeTab`: Grants temporary user-initiated access to the currently active tab.
     - `tabs`: Reads the active tab's URL and title as the user switches tabs while the persistent side panel is open, and calls `tabs.captureVisibleTab` when the user clicks Capture.
     - `scripting`: Injects the bounded, privacy-safe DOM and computed-style extractor strictly when the user clicks Capture.
     - `host_permissions` (`<all_urls>`): Required because screenshot capture and DOM extraction are initiated from a persistent side panel across user-selected websites, including after switching tabs without re-clicking the toolbar icon.
   - **Remote code:** No — all JavaScript is bundled inside the extension package.
   - **Data usage certification:** Werly operates 100% locally using browser IndexedDB (`werly_local_db`). It collects no telemetry, sends no network requests, and never reads passwords, form values, cookies, or browser storage.
   - **Privacy policy URL:** Host `PRIVACY.md` at a public HTTPS URL and enter it in the dashboard.
5. **Distribution:** Save as draft or select visibility and review before publishing.

---

## 6. Microsoft Edge Add-ons Submission Checklist

1. Sign in to [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview).
2. Select **Create new extension**.
3. Upload the same package: `release/werly-v1.0.0-store.zip`.
4. **Properties & Privacy:**
   - Confirm category (e.g., *Developer Tools*).
   - Provide the hosted URL for `PRIVACY.md`.
   - Provide the same **single-purpose** and **permission justifications** listed in Section 5 above (especially for `tabs` and `<all_urls>`).
5. **Store Listing:**
   - Name: `Werly`
   - Short description: `Understand websites. Track their evolution. Build with context.`
   - Upload the `300×300` store logo (Edge requires a 300×300 logo in the Partner Center UI in addition to the manifest icons) and screenshots.
6. **Submit for certification** only after completing the manual end-to-end load check in both Chrome (`chrome://extensions` → Load unpacked `dist/`) and Edge (`edge://extensions` → Load unpacked `dist/`).

---

## 7. Manual Browser Verification Before Submitting

Because automated tests run in `jsdom`, perform one manual smoke test in Chrome and Edge against the unpacked `dist/` build (or extracted ZIP):

1. Open `chrome://extensions` / `edge://extensions`, enable **Developer mode**, load unpacked `dist/`.
2. Click the **Werly** toolbar icon on a standard `https://` page — confirm the side panel opens with no console/service-worker errors.
3. Capture a snapshot (both **Visible viewport** and **Full page**).
4. Save it to **Library**, reload the browser, and confirm persistence.
5. Capture a second snapshot and verify **Compare** (side-by-side, overlay, visual diff).
6. Verify **Design** (tokens, structure tree, SVG wireframe).
7. Verify **Export** downloads a valid ZIP package.
8. Verify **Delete** removes the snapshot and screenshot blob after confirmation.
