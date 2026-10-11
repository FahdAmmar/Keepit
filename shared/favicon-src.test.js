import { afterEach, describe, expect, it } from "vitest";
import { faviconSrc } from "./favicon-src.js";

const EXT = "chrome-extension://abc123";

describe("faviconSrc", () => {
  afterEach(() => {
    delete globalThis.chrome;
  });

  it("uses the browser favicon cache for http(s) pages, never the stored remote URL", () => {
    globalThis.chrome = { runtime: { getURL: (path) => `${EXT}${path}` } };
    const src = faviconSrc("https://a.test/x?y=1", "https://a.test/favicon.ico");

    const url = new URL(src);
    expect(src.split("?")[0]).toBe(`${EXT}/_favicon/`);
    expect(url.searchParams.get("pageUrl")).toBe("https://a.test/x?y=1");
    expect(url.searchParams.get("size")).toBe("32");
  });

  it("works for pages that have no stored favicon", () => {
    globalThis.chrome = { runtime: { getURL: (path) => `${EXT}${path}` } };
    expect(faviconSrc("http://b.test/")).toContain("/_favicon/?pageUrl=");
  });

  it("falls back to a safe stored URL where the extension API is unavailable", () => {
    expect(faviconSrc("https://a.test/", "https://a.test/f.ico")).toBe("https://a.test/f.ico");
  });

  it("returns null when there is nothing safe to show", () => {
    expect(faviconSrc("not a url", "javascript:alert(1)")).toBeNull();
    expect(faviconSrc("ftp://a.test/", undefined)).toBeNull();
  });
});
