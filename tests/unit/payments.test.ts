import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { MockPaymentProvider } from "@/lib/payments/mock";
import { PaystackPaymentProvider } from "@/lib/payments/paystack";
import { StripePaymentProvider } from "@/lib/payments/stripe";
import { hmacHex } from "@/lib/security/crypto";
import { resetEnvCache } from "@/lib/env";

describe("Payment Providers and Webhook Signature Verification", () => {
  beforeAll(() => {
    process.env.APP_URL = "http://localhost:3000";
    process.env.PLATFORM_ROOT_DOMAIN = "storeforge.test";
    process.env.MONGODB_URI = "mongodb://localhost:27017/storeforge_test";
    process.env.AUTH_SECRET = "super-secret-auth-key-at-least-32-chars-long";
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    resetEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("verifies Mock provider webhook signature", () => {
    const mock = new MockPaymentProvider();
    const secret = "test_webhook_secret";
    const body = JSON.stringify({ event: "charge.success", data: { reference: "ref_1" } });
    const sig = hmacHex("sha256", secret, body);

    expect(mock.verifyWebhookSignature(body, sig, secret)).toBe(true);
    expect(mock.verifyWebhookSignature(body, "wrong_sig", secret)).toBe(false);
  });

  it("verifies Paystack HMAC-SHA512 webhook signature and rejects empty signatures", () => {
    const pstk = new PaystackPaymentProvider();
    const secret = "sk_test_paystack_secret_key";
    const body = JSON.stringify({ event: "charge.success", data: { id: 9876, reference: "pstk_ref" } });
    const sig = hmacHex("sha512", secret, body);

    expect(pstk.verifyWebhookSignature(body, sig, secret)).toBe(true);
    expect(pstk.verifyWebhookSignature(body, sig.toUpperCase(), secret)).toBe(true);
    expect(pstk.verifyWebhookSignature(body, "wrong_sig", secret)).toBe(false);
    expect(pstk.verifyWebhookSignature(body, "", secret)).toBe(false);
  });

  it("parses Paystack webhook events deterministically and rejects malformed payloads", () => {
    const pstk = new PaystackPaymentProvider();
    const validBody = JSON.stringify({
      event: "charge.success",
      data: {
        id: 445566,
        reference: "pstk_order1_1700000000",
        amount: 250000,
        currency: "ngn",
      },
    });

    const parsed = pstk.parseWebhookEvent(validBody);
    expect(parsed).not.toBeNull();
    expect(parsed?.eventId).toBe("charge.success:445566");
    expect(parsed?.reference).toBe("pstk_order1_1700000000");
    expect(parsed?.amount).toBe(250000);
    expect(parsed?.currency).toBe("NGN");
    expect(parsed?.status).toBe("succeeded");

    expect(pstk.parseWebhookEvent(JSON.stringify({ event: "charge.success", data: {} }))).toBeNull();
    expect(pstk.parseWebhookEvent("not-json")).toBeNull();
  });

  it("initializes and verifies Paystack transactions via REST API", async () => {
    const pstk = new PaystackPaymentProvider();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: true,
          message: "Authorization URL created",
          data: {
            authorization_url: "https://checkout.paystack.com/acc_123",
            access_code: "acc_123",
            reference: "pstk_ord1_999",
          },
        }),
        { status: 200 },
      ),
    );

    const initRes = await pstk.initialize(
      { secretKey: "sk_test_demo123", mode: "test" },
      {
        tenantId: "t1",
        orderId: "ord1",
        orderNumber: 101,
        amount: 500000,
        currency: "NGN",
        customerEmail: "buyer@example.com",
        returnUrl: "https://commefy.com/store/demo/orders/confirm",
        cancelUrl: "https://commefy.com/store/demo/checkout",
      },
    );

    expect(initRes.checkoutUrl).toBe("https://checkout.paystack.com/acc_123");
    expect(initRes.reference).toBe("pstk_ord1_999");

    const [, reqInit] = fetchSpy.mock.calls[0];
    const sentBody = JSON.parse(reqInit?.body as string);
    expect(sentBody.amount).toBe(500000);
    expect(sentBody.currency).toBe("NGN");
    expect(sentBody.metadata.cancel_action).toBe("https://commefy.com/store/demo/checkout");

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: true,
          data: {
            id: 778899,
            status: "success",
            reference: "pstk_ord1_999",
            amount: 500000,
            currency: "NGN",
          },
        }),
        { status: 200 },
      ),
    );

    const verifyRes = await pstk.verify({ secretKey: "sk_test_demo123", mode: "test" }, "pstk_ord1_999");
    expect(verifyRes.verified).toBe(true);
    expect(verifyRes.status).toBe("succeeded");
    expect(verifyRes.amount).toBe(500000);
    expect(verifyRes.currency).toBe("NGN");
    expect(verifyRes.providerTransactionId).toBe("778899");
  });

  it("verifies Stripe timestamped HMAC-SHA256 signature with replay tolerance", () => {
    const stripe = new StripePaymentProvider();
    const secret = "whsec_stripe_test_secret";
    const body = JSON.stringify({ type: "checkout.session.completed", id: "evt_123" });
    const nowSec = Math.floor(Date.now() / 1000);

    const payload = `${nowSec}.${body}`;
    const sig = hmacHex("sha256", secret, payload);
    const header = `t=${nowSec},v1=${sig}`;

    expect(stripe.verifyWebhookSignature(body, header, secret)).toBe(true);

    // Tampered payload fails
    expect(stripe.verifyWebhookSignature('{"tampered":true}', header, secret)).toBe(false);

    // Expired timestamp (older than 5 minutes) fails replay check
    const oldSec = nowSec - 400;
    const oldPayload = `${oldSec}.${body}`;
    const oldSig = hmacHex("sha256", secret, oldPayload);
    const oldHeader = `t=${oldSec},v1=${oldSig}`;
    expect(stripe.verifyWebhookSignature(body, oldHeader, secret)).toBe(false);
  });
});
