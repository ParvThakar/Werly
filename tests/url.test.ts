import { describe, expect, it } from "vitest";
import {
  formatDisplayUrl,
  isRestrictedUrl,
  parseDomain,
} from "../src/shared/utils/url";

describe("parseDomain", () => {
  it("extracts hostname from valid http/https URLs", () => {
    expect(parseDomain("https://example.com/pricing?plan=pro")).toBe(
      "example.com",
    );
    expect(parseDomain("http://localhost:5173/dashboard")).toBe("localhost");
  });

  it("returns null for invalid URLs", () => {
    expect(parseDomain("not a url")).toBeNull();
    expect(parseDomain("")).toBeNull();
  });
});

describe("isRestrictedUrl", () => {
  it("allows standard http and https pages", () => {
    expect(isRestrictedUrl("https://example.com")).toBe(false);
    expect(isRestrictedUrl("http://localhost:3000/app")).toBe(false);
  });

  it("flags browser internal and web store pages as restricted", () => {
    expect(isRestrictedUrl("chrome://extensions")).toBe(true);
    expect(isRestrictedUrl("chrome-extension://abc123/sidepanel.html")).toBe(
      true,
    );
    expect(isRestrictedUrl("about:blank")).toBe(true);
    expect(isRestrictedUrl("edge://settings")).toBe(true);
    expect(isRestrictedUrl("brave://settings")).toBe(true);
    expect(isRestrictedUrl("opera://extensions")).toBe(true);
    expect(isRestrictedUrl("vivaldi://settings")).toBe(true);
    expect(isRestrictedUrl("moz-extension://abc123/sidepanel.html")).toBe(true);
    expect(
      isRestrictedUrl("https://chromewebstore.google.com/detail/example/id"),
    ).toBe(true);
    expect(isRestrictedUrl("https://chrome.google.com/webstore/category/ext")).toBe(
      true,
    );
    expect(
      isRestrictedUrl("https://microsoftedge.microsoft.com/addons/detail/x"),
    ).toBe(true);
    expect(
      isRestrictedUrl("https://addons.mozilla.org/en-US/firefox/addon/x/"),
    ).toBe(true);
  });

  it("flags invalid or non-http URLs as restricted", () => {
    expect(isRestrictedUrl("file:///C:/index.html")).toBe(true);
    expect(isRestrictedUrl("")).toBe(true);
  });
});

describe("formatDisplayUrl", () => {
  it("returns short URLs unchanged", () => {
    expect(formatDisplayUrl("https://example.com")).toBe("https://example.com");
  });

  it("truncates URLs longer than maxLength with an ellipsis", () => {
    const longUrl = `https://example.com/${"a".repeat(120)}`;
    const formatted = formatDisplayUrl(longUrl, 40);
    expect(formatted.length).toBe(40);
    expect(formatted.endsWith("…")).toBe(true);
  });
});
