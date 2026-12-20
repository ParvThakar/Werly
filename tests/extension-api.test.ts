import { afterEach, describe, expect, it, vi } from "vitest";
import { getExtensionApi } from "../src/shared/utils/extension-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getExtensionApi", () => {
  it("prefers the standard `browser` namespace when runtime is present (e.g., Firefox)", () => {
    const firefoxApi = { runtime: { id: "werly@local.extension" }, tabs: {} };
    const chromeApi = { runtime: { id: "chrome-id" }, tabs: {} };
    vi.stubGlobal("browser", firefoxApi);
    vi.stubGlobal("chrome", chromeApi);

    expect(getExtensionApi()).toBe(firefoxApi);
  });

  it("uses `chrome` on Chromium-based browsers when `browser` is absent", () => {
    const chromeApi = { runtime: { id: "chrome-id" }, tabs: {} };
    vi.stubGlobal("browser", undefined);
    vi.stubGlobal("chrome", chromeApi);

    expect(getExtensionApi()).toBe(chromeApi);
  });

  it("falls back to partial stubs when runtime is omitted", () => {
    const partialChrome = { tabs: { query: vi.fn() } };
    vi.stubGlobal("browser", undefined);
    vi.stubGlobal("chrome", partialChrome);

    expect(getExtensionApi()).toBe(partialChrome);
  });

  it("returns undefined outside extension contexts", () => {
    vi.stubGlobal("browser", undefined);
    vi.stubGlobal("chrome", undefined);

    expect(getExtensionApi()).toBeUndefined();
  });
});
