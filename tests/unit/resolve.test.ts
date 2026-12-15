import { describe, it, expect, beforeAll } from "vitest";
import { classifyHost } from "@/lib/tenant/resolve";
import {
  storeHref,
  extractPlatformApex,
  supportsSubdomainRouting,
  buildStorePublicUrl,
} from "@/lib/tenant/urls";
import { resetEnvCache } from "@/lib/env";

describe("Host Classification and Tenant Routing", () => {
  beforeAll(() => {
    process.env.APP_URL = "http://localhost:3000";
    process.env.PLATFORM_ROOT_DOMAIN = "storeforge.test";
    process.env.MONGODB_URI = "mongodb://localhost:27017/storeforge_test";
    process.env.AUTH_SECRET = "super-secret-auth-key-at-least-32-chars-long";
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    resetEnvCache();
  });

  it("classifies root domain as platform", () => {
    expect(classifyHost("storeforge.test").type).toBe("platform");
    expect(classifyHost("www.storeforge.test").type).toBe("platform");
    expect(classifyHost("localhost").type).toBe("platform");
  });

  it("classifies subdomains correctly", () => {
    const res = classifyHost("acme.storeforge.test");
    expect(res.type).toBe("subdomain");
    expect(res.subdomain).toBe("acme");
  });

  it("classifies external domains as custom domains", () => {
    const res = classifyHost("www.acmestore.com");
    expect(res.type).toBe("custom_domain");
    expect(res.host).toBe("www.acmestore.com");
  });

  it("handles ports in host headers gracefully", () => {
    const res = classifyHost("store-b.storeforge.test:3000");
    expect(res.type).toBe("subdomain");
    expect(res.subdomain).toBe("store-b");
  });
});

describe("Storefront Subdomain URL Builders", () => {
  it("extracts apex domain and detects subdomain routing eligibility", () => {
    expect(extractPlatformApex("www.commefy.store")).toBe("commefy.store");
    expect(extractPlatformApex("https://commefy.store/")).toBe("commefy.store");
    expect(supportsSubdomainRouting("commefy.store")).toBe(true);
    expect(supportsSubdomainRouting("www.commefy.store")).toBe(true);
    expect(supportsSubdomainRouting("localhost:3000")).toBe(false);
    expect(supportsSubdomainRouting("127.0.0.1:3000")).toBe(false);
    expect(supportsSubdomainRouting("commefy.vercel.app")).toBe(false);
  });

  it("joins storefront basePath and subPath consistently", () => {
    expect(storeHref("", "")).toBe("/");
    expect(storeHref("", "/products")).toBe("/products");
    expect(storeHref("", "checkout")).toBe("/checkout");
    expect(storeHref("/store/winners-shop", "")).toBe("/store/winners-shop");
    expect(storeHref("/store/winners-shop", "/products")).toBe("/store/winners-shop/products");
  });

  it("builds public subdomain URLs for custom domains and falls back on localhost/vercel", () => {
    expect(
      buildStorePublicUrl({
        slug: "winners-shop",
        rootDomain: "www.commefy.store",
      }),
    ).toBe("https://winners-shop.commefy.store");

    expect(
      buildStorePublicUrl({
        slug: "winners-shop",
        rootDomain: "commefy.store",
        subPath: "/products/sneakers",
      }),
    ).toBe("https://winners-shop.commefy.store/products/sneakers");

    expect(
      buildStorePublicUrl({
        slug: "winners-shop",
        rootDomain: "commefy.vercel.app",
        subPath: "/products",
      }),
    ).toBe("/store/winners-shop/products");

    expect(
      buildStorePublicUrl({
        slug: "winners-shop",
        rootDomain: "localhost:3000",
        appOrigin: "http://localhost:3000",
        absolute: true,
      }),
    ).toBe("http://localhost:3000/store/winners-shop");

    expect(
      buildStorePublicUrl({
        slug: "winners-shop",
        rootDomain: "commefy.store",
        customDomain: "shop.winners.com",
        subPath: "/about",
      }),
    ).toBe("https://shop.winners.com/about");
  });
});
