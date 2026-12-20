import { afterEach, describe, expect, it, vi } from "vitest";
import { getActiveTabInfo } from "../src/shared/services/active-tab";

function setMockChrome(chromeMock: unknown) {
  vi.stubGlobal("chrome", chromeMock);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getActiveTabInfo", () => {
  it("returns available state for a standard web page", async () => {
    setMockChrome({
      tabs: {
        query: vi.fn().mockResolvedValue([
          {
            id: 42,
            title: "Example Domain",
            url: "https://example.com/about",
          },
        ]),
      },
    });

    const result = await getActiveTabInfo();
    expect(result).toEqual({
      status: "available",
      tabId: 42,
      title: "Example Domain",
      url: "https://example.com/about",
      domain: "example.com",
      isRestricted: false,
    });
  });

  it("marks restricted browser pages accurately", async () => {
    setMockChrome({
      tabs: {
        query: vi.fn().mockResolvedValue([
          {
            id: 7,
            title: "Extensions",
            url: "chrome://extensions",
          },
        ]),
      },
    });

    const result = await getActiveTabInfo();
    expect(result.status).toBe("available");
    if (result.status === "available") {
      expect(result.isRestricted).toBe(true);
      expect(result.domain).toBe("extensions");
    }
  });

  it("returns unavailable when activeTab does not expose URL or title", async () => {
    setMockChrome({
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 3 }]),
      },
    });

    const result = await getActiveTabInfo();
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toContain("activeTab");
    }
  });

  it("returns unavailable when Chrome tabs API is missing", async () => {
    setMockChrome(undefined);

    const result = await getActiveTabInfo();
    expect(result.status).toBe("unavailable");
  });

  it("returns unavailable when chrome.tabs.query throws", async () => {
    setMockChrome({
      tabs: {
        query: vi.fn().mockRejectedValue(new Error("Permission denied")),
      },
    });

    const result = await getActiveTabInfo();
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toContain("Permission denied");
    }
  });
});
