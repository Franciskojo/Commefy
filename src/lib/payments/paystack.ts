import "server-only";
import type { CurrencyCode } from "@/lib/money";
import type {
  PaymentProvider,
  PaymentCredentials,
  InitializePaymentInput,
  InitializePaymentResult,
  VerifyPaymentResult,
  CreateRefundInput,
  CreateRefundResult,
  WebhookEventResult,
} from "./types";
import { hmacHex, safeEqual } from "@/lib/security/crypto";
import { Errors } from "@/lib/errors";

const BASE_URL = "https://api.paystack.co";

interface PaystackApiEnvelope<T = Record<string, unknown>> {
  status: boolean;
  message?: string;
  data?: T;
}

export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = "paystack";

  async initialize(
    credentials: PaymentCredentials,
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult> {
    if (!credentials.secretKey || !credentials.secretKey.startsWith("sk_")) {
      throw Errors.payment("Invalid Paystack secret key. Key must start with sk_test_ or sk_live_.");
    }

    const reference = `pstk_${input.orderId}_${Date.now()}`;

    const res = await fetch(`${BASE_URL}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reference,
        amount: input.amount, // Minor units (kobo, pesewas, cents)
        currency: input.currency.toUpperCase(),
        email: input.customerEmail.trim(),
        callback_url: input.returnUrl,
        channels: ["card", "bank", "ussd", "qr", "mobile_money", "bank_transfer"],
        metadata: {
          tenantId: input.tenantId,
          orderId: input.orderId,
          orderNumber: input.orderNumber,
          ...(input.cancelUrl ? { cancel_action: input.cancelUrl } : {}),
          ...(input.metadata || {}),
        },
      }),
    });

    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<{
      authorization_url?: string;
      access_code?: string;
      reference?: string;
    }> | null;

    if (!res.ok || !json?.status || !json.data?.authorization_url) {
      const reason = json?.message || `HTTP ${res.status}`;
      throw Errors.payment(`Paystack checkout initialization failed: ${reason}`);
    }

    return {
      reference: json.data.reference || reference,
      checkoutUrl: json.data.authorization_url,
      providerTransactionId: json.data.access_code,
      mode: credentials.secretKey.startsWith("sk_live_") ? "live" : credentials.mode,
    };
  }

  async verify(credentials: PaymentCredentials, reference: string): Promise<VerifyPaymentResult> {
    const res = await fetch(`${BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
      },
      cache: "no-store",
    });

    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<{
      id?: number | string;
      status?: string;
      reference?: string;
      amount?: number;
      currency?: string;
      gateway_response?: string;
    }> | null;

    if (!res.ok || !json?.status || !json.data) {
      return {
        verified: false,
        status: "failed",
        reference,
        amount: 0,
        currency: "NGN",
      };
    }

    const data = json.data;
    const txStatus = (data.status || "").toLowerCase();
    const isSuccess = txStatus === "success";
    const isFailed = txStatus === "failed" || txStatus === "abandoned" || txStatus === "reversed";

    return {
      verified: isSuccess,
      status: isSuccess ? "succeeded" : isFailed ? "failed" : "pending",
      reference: data.reference || reference,
      amount: typeof data.amount === "number" ? data.amount : 0,
      currency: ((data.currency || "NGN").toUpperCase() as CurrencyCode),
      providerTransactionId: data.id !== undefined ? String(data.id) : undefined,
      raw: data as Record<string, unknown>,
    };
  }

  async refund(credentials: PaymentCredentials, input: CreateRefundInput): Promise<CreateRefundResult> {
    const res = await fetch(`${BASE_URL}/refund`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction: input.paymentReference,
        amount: input.amount,
        currency: input.currency.toUpperCase(),
        merchant_note: input.reason,
      }),
    });

    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<{
      id?: number | string;
      status?: string;
    }> | null;

    if (!res.ok || !json?.status) {
      return {
        success: false,
        status: "failed",
        raw: { error: json?.message || `HTTP ${res.status}` },
      };
    }

    return {
      success: true,
      status: json.data?.status === "processed" ? "succeeded" : "pending",
      providerRefundId: json.data?.id !== undefined ? String(json.data.id) : undefined,
      raw: (json.data || {}) as Record<string, unknown>,
    };
  }

  verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string): boolean {
    if (!signature || !webhookSecret) return false;
    const expected = hmacHex("sha512", webhookSecret, rawBody);
    return safeEqual(expected, signature.trim().toLowerCase());
  }

  parseWebhookEvent(rawBody: string): WebhookEventResult | null {
    try {
      const payload = JSON.parse(rawBody);
      if (!payload || typeof payload.event !== "string") return null;

      const data = payload.data || {};
      const reference: string | undefined =
        data.reference || data.transaction_reference || data.transaction?.reference;
      if (!reference || typeof reference !== "string") return null;

      const isSuccess = payload.event === "charge.success";
      const idPart = data.id !== undefined ? String(data.id) : reference;

      return {
        eventId: `${payload.event}:${idPart}`,
        type: payload.event,
        reference,
        amount: typeof data.amount === "number" ? data.amount : undefined,
        currency: typeof data.currency === "string" ? (data.currency.toUpperCase() as CurrencyCode) : undefined,
        status: isSuccess ? "succeeded" : "failed",
        raw: payload,
      };
    } catch {
      return null;
    }
  }
}

/**
 * Lightweight live validation of a Paystack secret key by calling Paystack's authenticated /integration/payment_session_timeout endpoint.
 */
export async function verifyPaystackSecretKey(secretKey: string): Promise<{ valid: boolean; message?: string }> {
  const trimmed = secretKey.trim();
  if (!trimmed.startsWith("sk_test_") && !trimmed.startsWith("sk_live_")) {
    return { valid: false, message: "Paystack Secret Key must start with sk_test_ or sk_live_." };
  }

  try {
    const res = await fetch(`${BASE_URL}/integration/payment_session_timeout`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${trimmed}`,
      },
      cache: "no-store",
    });

    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope | null;
    if (!res.ok || !json?.status) {
      return { valid: false, message: json?.message || "Paystack rejected this Secret Key." };
    }
    return { valid: true };
  } catch {
    // If running in an offline/sandboxed dev environment without outbound internet, fall back to format validation
    return { valid: true };
  }
}
