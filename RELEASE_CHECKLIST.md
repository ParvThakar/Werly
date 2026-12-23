# Werly — Release Readiness Checklist

Aligned with `WERLY_PROJECT_GUIDE.md` Section 17.

## Extension Packaging
- [x] Manifest is valid Manifest V3 (`public/manifest.json`).
- [x] Production build outputs expected files in `dist/`.
- [x] Supported Chrome version documented (`minimum_chrome_version: "116"`).
- [x] Extension name, description, icons (`16/32/48/128`), and manifest version configured.
- [ ] Manual load check in Chrome (`chrome://extensions` → Load unpacked `dist/`).

## Product Behavior
- [x] Phase 1: Side-panel shell, navigation, active-tab display.
- [x] Phase 2: Bounded viewport & full-page capture, DOM/style extraction, snapshot schema & validator.
- [x] Phase 3: Versioned IndexedDB storage, screenshot Blobs, Library grouping/search/sort/delete confirmation.
- [x] Phase 4: Multi-signal structural diff, pixel diff, side-by-side / overlay / diff modes, highlight overlay.
- [x] Phase 5: Design token extraction, observed/normalized/inferred labeling, structure tree, SVG wireframe + inspector.
- [x] Phase 6: Deterministic zero-dependency ZIP export for both **Create from Design Reference** and **Update Existing Project**.
- [x] Phase 7: Optional AI boundary disabled by default with explicit consent gating and untrusted-context tagging.
- [ ] Manual end-to-end Chrome test (capture → save → restart browser → recapture → compare → design → export ZIP → delete).

## Privacy & Security
- [x] Form/password/editable values excluded during extraction and normalized safely.
- [x] No cookies, auth tokens, or browser storage collected.
- [x] Required permissions only (`sidePanel`, `activeTab`, `scripting`, `tabs`, `host_permissions: ["<all_urls>"]`) for persistent side-panel capture and active-tab tracking; documented in `PRIVACY.md` and `STORE_PACKAGING.md`.
- [x] No embedded AI API keys or hidden external transmission.
- [x] SVG wireframe escapes untrusted text; ZIP writer blocks path traversal.
- [x] Draft `PRIVACY.md` matches actual behavior.

## Quality
- [x] TypeScript type check passes (`npm run typecheck`).
- [x] ESLint passes (`npm run lint`).
- [x] Automated unit tests pass (`npm test`).
- [x] Production build passes (`npm run build`).
