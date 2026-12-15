import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import {
  serializeJsonLd,
  safeImageUrl,
  safeStoreRedirectPath,
  escapeRegex,
} from "@/lib/security/sanitize";
import { verifySubscriptionPaymentMatch } from "@/features/subscriptions/service";
import { verifyTotpCode, generateTotpCode, generateTotpSecret, verifyAndConsumeRecoveryCode, generateRecoveryCodes } from "@/lib/auth/totp";
import { checkRateLimit } from "@/lib/security/ratelimit";
import { resetEnvCache } from "@/lib/env";

const mockFindOneAndUpdate = vi.fn();

vi.mock("@/lib/db/collections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/collections")>();
  return {
    ...actual,
    platformCollection: vi.fn(async (name: string) => {
      if (name === "rateLimits") {
        return { findOneAndUpdate: mockFindOneAndUpdate };
      }
      return actual.platformCollection(name as any);
    }),
  };
});

describe("Security Hardening Regression Tests", () => {
  beforeAll(() => {
    process.env.APP_URL = "https://commefy.com";
    process.env.PLATFORM_ROOT_DOMAIN = "commefy.com";
    process.env.MONGODB_URI = "mongodb://localhost:27017/commefy_test";
    process.env.AUTH_SECRET = "super-secret-auth-key-at-least-32-chars-long";
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    process.env.RATE_LIMIT_ENABLED = "true";
    resetEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockFindOneAndUpdate.mockReset();
  });

  it("neutralizes </script> breakout XSS in JSON-LD serialization", () => {
    const payload = {
      name: 'Sneakers</script><script>alert("xss")</script>',
      description: "Great & comfortable > all others",
    };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");
  });

  it("validates image URLs and rejects javascript:, data:, and protocol-relative schemes", () => {
    expect(safeImageUrl("https://res.cloudinary.com/demo/image/upload/v1/shoe.png")).toBe(
      "https://res.cloudinary.com/demo/image/upload/v1/shoe.png",
    );
    expect(safeImageUrl("/commefy-icon.svg")).toBe("/commefy-icon.svg");
    expect(safeImageUrl("http://localhost:3000/logo.png")).toBe("http://localhost:3000/logo.png");

    // Unsafe schemes / open paths rejected
    expect(safeImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeImageUrl("data:text/html,<script>alert(1)</script>")).toBeUndefined();
    expect(safeImageUrl("vbscript:msgbox(1)")).toBeUndefined();
    expect(safeImageUrl("//evil.com/payload.png")).toBeUndefined();
    expect(safeImageUrl("http://evil.com/insecure.png")).toBeUndefined();
    expect(safeImageUrl("/\\evil.com/payload.png")).toBeUndefined();
    expect(safeImageUrl("")).toBeUndefined();
  });

  it("restricts customer redirects strictly to the target storefront slug boundary", () => {
    expect(safeStoreRedirectPath("/store/acme", "acme", "/store/acme/account")).toBe("/store/acme");
    expect(safeStoreRedirectPath("/store/acme/account?tab=orders", "acme", "/store/acme/account")).toBe(
      "/store/acme/account?tab=orders",
    );

    // Prefix confusion & external redirects blocked
    expect(safeStoreRedirectPath("/store/acme-evil/phish", "acme", "/store/acme/account")).toBe(
      "/store/acme/account",
    );
    expect(safeStoreRedirectPath("/admin/acme", "acme", "/store/acme/account")).toBe(
      "/store/acme/account",
    );
    expect(safeStoreRedirectPath("//evil.com", "acme", "/store/acme/account")).toBe(
      "/store/acme/account",
    );
    expect(safeStoreRedirectPath("/\\evil.com", "acme", "/store/acme/account")).toBe(
      "/store/acme/account",
    );
  });

  it("enforces safeStoreRedirectPath boundary on tenant subdomains (basePath = '')", () => {
    expect(safeStoreRedirectPath("/", "acme", "/account", "")).toBe("/");
    expect(safeStoreRedirectPath("/account/orders?page=2", "acme", "/account", "")).toBe(
      "/account/orders?page=2",
    );
    expect(safeStoreRedirectPath("/products/running-shoe", "acme", "/account", "")).toBe(
      "/products/running-shoe",
    );

    // Block reserved platform paths and cross-tenant store prefixes under subdomains
    expect(safeStoreRedirectPath("/admin/acme", "acme", "/account", "")).toBe("/account");
    expect(safeStoreRedirectPath("/platform", "acme", "/account", "")).toBe("/account");
    expect(safeStoreRedirectPath("/auth/login", "acme", "/account", "")).toBe("/account");
    expect(safeStoreRedirectPath("/api/health", "acme", "/account", "")).toBe("/account");
    expect(safeStoreRedirectPath("/store/other-tenant", "acme", "/account", "")).toBe("/account");
    expect(safeStoreRedirectPath("https://evil.com", "acme", "/account", "")).toBe("/account");
  });

  it("prevents SaaS billing plan spoofing, cross-tenant replay, and underpayment", () => {
    const baseVerify = {
      verified: true,
      status: "succeeded" as const,
      reference: "pstk_sub_t1_pro_123",
      amount: 2900,
      currency: "USD" as const,
      raw: {
        metadata: {
          scope: "billing",
          tenantId: "tenant_1",
          planId: "pro",
        },
      },
    };

    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_1",
        expectedPlanId: "pro",
        planPriceMonthly: 2900,
        planCurrency: "USD",
        verifyResult: baseVerify,
      }).ok,
    ).toBe(true);

    // Reject storefront order replayed against billing callback
    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_1",
        expectedPlanId: "pro",
        planPriceMonthly: 2900,
        planCurrency: "USD",
        verifyResult: {
          ...baseVerify,
          raw: { metadata: { tenantId: "tenant_1", orderId: "ord_1" } },
        },
      }).ok,
    ).toBe(false);

    // Reject cross-tenant transaction replay
    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_2",
        expectedPlanId: "pro",
        planPriceMonthly: 2900,
        planCurrency: "USD",
        verifyResult: baseVerify,
      }).ok,
    ).toBe(false);

    // Reject cheaper plan payment replayed for Enterprise plan (?planId=enterprise)
    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_1",
        expectedPlanId: "enterprise",
        planPriceMonthly: 9900,
        planCurrency: "USD",
        verifyResult: baseVerify,
      }).ok,
    ).toBe(false);

    // Reject underpayment
    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_1",
        expectedPlanId: "pro",
        planPriceMonthly: 2900,
        planCurrency: "USD",
        verifyResult: { ...baseVerify, amount: 100 },
      }).ok,
    ).toBe(false);

    // Reject currency mismatch (e.g. 2900 NGN instead of 2900 USD)
    expect(
      verifySubscriptionPaymentMatch({
        expectedTenantId: "tenant_1",
        expectedPlanId: "pro",
        planPriceMonthly: 2900,
        planCurrency: "USD",
        verifyResult: { ...baseVerify, currency: "NGN" },
      }).ok,
    ).toBe(false);
  });

  it("buckets rate limit keys by fixed time window so windows reset cleanly without waiting for TTL sweep", async () => {
    const counts = new Map<string, number>();
    mockFindOneAndUpdate.mockImplementation(async (filter: { _id: string }) => {
      const next = (counts.get(filter._id) || 0) + 1;
      counts.set(filter._id, next);
      return { _id: filter._id, count: next, expiresAt: new Date(Date.now() + 60_000) };
    });

    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const r1 = await checkRateLimit({ key: "sa:login:ip1", max: 2, windowSeconds: 60 });
    const r2 = await checkRateLimit({ key: "sa:login:ip1", max: 2, windowSeconds: 60 });
    const r3 = await checkRateLimit({ key: "sa:login:ip1", max: 2, windowSeconds: 60 });

    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(r3.success).toBe(false);

    // Advance past 60s window boundary
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_060_000);
    const r4 = await checkRateLimit({ key: "sa:login:ip1", max: 2, windowSeconds: 60 });
    expect(r4.success).toBe(true);
    expect(r4.remaining).toBe(1);
  });

  it("verifies TOTP and recovery codes in constant time", () => {
    const secret = generateTotpSecret();
    const step = Math.floor(Date.now() / 30000);
    const code = generateTotpCode(secret, step);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, "000000")).toBe(code === "000000");

    const { codes, hashes } = generateRecoveryCodes(3);
    const consumed = verifyAndConsumeRecoveryCode(codes[1], hashes);
    expect(consumed.valid).toBe(true);
    expect(consumed.remainingHashes).toHaveLength(2);
    expect(verifyAndConsumeRecoveryCode(codes[1], consumed.remainingHashes).valid).toBe(false);
  });

  it("escapes ReDoS payloads safely for MongoDB regex queries", () => {
    const redosPayload = "(a+)+$";
    const escaped = escapeRegex(redosPayload);
    expect(escaped).toBe("\\(a\\+\\)\\+\\$");
    const rx = new RegExp(escaped, "i");
    expect(rx.test("(a+)+$")).toBe(true);
    expect(rx.test("aaaaaaaaaaaaaaaaaaaaaaaaaaaa!")).toBe(false);
  });
});
