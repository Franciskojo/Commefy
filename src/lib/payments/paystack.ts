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

export interface PaystackBankOption {
  name: string;
  code: string;
  country?: string;
}

export const FALLBACK_PAYSTACK_BANKS: readonly PaystackBankOption[] = [
  { name: "Access Bank", code: "044" },
  { name: "Citibank Nigeria", code: "023" },
  { name: "Ecobank Nigeria", code: "050" },
  { name: "Fidelity Bank", code: "070" },
  { name: "First Bank of Nigeria", code: "011" },
  { name: "First City Monument Bank (FCMB)", code: "214" },
  { name: "Globus Bank", code: "00103" },
  { name: "Guaranty Trust Bank (GTBank)", code: "058" },
  { name: "Keystone Bank", code: "082" },
  { name: "Kuda Bank", code: "50211" },
  { name: "Moniepoint MFB", code: "50515" },
  { name: "OPay Digital Services", code: "999992" },
  { name: "PalmPay", code: "999991" },
  { name: "Polaris Bank", code: "076" },
  { name: "Providus Bank", code: "101" },
  { name: "Stanbic IBTC Bank", code: "221" },
  { name: "Standard Chartered Bank", code: "068" },
  { name: "Sterling Bank", code: "232" },
  { name: "Union Bank of Nigeria", code: "032" },
  { name: "United Bank For Africa (UBA)", code: "033" },
  { name: "Unity Bank", code: "215" },
  { name: "Wema Bank", code: "035" },
  { name: "Zenith Bank", code: "057" },
];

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

    const payload: Record<string, unknown> = {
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
        ...(credentials.subaccountCode ? { payoutMode: "subaccount" } : {}),
        ...(input.cancelUrl ? { cancel_action: input.cancelUrl } : {}),
        ...(input.metadata || {}),
      },
    };

    // Automatic split payment to merchant's verified bank subaccount
    if (credentials.subaccountCode) {
      payload.subaccount = credentials.subaccountCode;
      payload.bearer = credentials.bearer || "subaccount";
    }

    const res = await fetch(`${BASE_URL}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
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
 * Lightweight live validation of a Paystack secret key.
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
    return { valid: true };
  }
}

/**
 * Fetches supported settlement banks from Paystack, falling back gracefully to built-in major banks if offline.
 */
export async function listPaystackBanks(secretKey?: string, country = "nigeria"): Promise<PaystackBankOption[]> {
  if (!secretKey) return [...FALLBACK_PAYSTACK_BANKS];
  try {
    const res = await fetch(
      `${BASE_URL}/bank?country=${encodeURIComponent(country)}&use_cursor=false&perPage=100`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
        next: { revalidate: 3600 },
      },
    );
    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<
      Array<{ name: string; code: string; active?: boolean }>
    > | null;

    if (!res.ok || !json?.status || !Array.isArray(json.data) || json.data.length === 0) {
      return [...FALLBACK_PAYSTACK_BANKS];
    }

    const seen = new Set<string>();
    const banks: PaystackBankOption[] = [];
    for (const b of json.data) {
      if (b.active === false || !b.code || seen.has(b.code)) continue;
      seen.add(b.code);
      banks.push({ name: b.name, code: b.code });
    }
    return banks.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [...FALLBACK_PAYSTACK_BANKS];
  }
}

/**
 * Resolves a merchant's bank account number + bank code via Paystack's NUBAN lookup to verify account ownership.
 */
export async function resolvePaystackBankAccount(
  secretKey: string,
  accountNumber: string,
  bankCode: string,
): Promise<{ accountName: string; accountNumber: string }> {
  const cleanAccount = accountNumber.replace(/\D/g, "");
  if (cleanAccount.length < 10) {
    throw Errors.validation("Account number must be at least 10 digits.");
  }
  if (!bankCode) {
    throw Errors.validation("Please select a settlement bank.");
  }

  const res = await fetch(
    `${BASE_URL}/bank/resolve?account_number=${encodeURIComponent(cleanAccount)}&bank_code=${encodeURIComponent(bankCode)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${secretKey}` },
      cache: "no-store",
    },
  );

  const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<{
    account_number?: string;
    account_name?: string;
  }> | null;

  if (!res.ok || !json?.status || !json.data?.account_name) {
    throw Errors.validation(
      json?.message || "Could not verify bank account name. Please check the bank and account number.",
    );
  }

  return {
    accountName: json.data.account_name,
    accountNumber: json.data.account_number || cleanAccount,
  };
}

/**
 * Creates or updates a dedicated Paystack Subaccount (`ACCT_xxxx`) for a tenant store so Paystack
 * settles sales directly into the merchant's bank account while retaining Commefy's platform commission.
 */
export async function createOrUpdatePaystackSubaccount(
  secretKey: string,
  params: {
    existingSubaccountCode?: string;
    businessName: string;
    bankCode: string;
    accountNumber: string;
    percentageCharge: number;
    primaryContactEmail?: string;
    tenantId: string;
  },
): Promise<{
  subaccountCode: string;
  accountName: string;
  bankName?: string;
}> {
  const cleanAccount = params.accountNumber.replace(/\D/g, "");
  const isUpdate = Boolean(params.existingSubaccountCode);
  const url = isUpdate
    ? `${BASE_URL}/subaccount/${encodeURIComponent(params.existingSubaccountCode!)}`
    : `${BASE_URL}/subaccount`;

  const res = await fetch(url, {
    method: isUpdate ? "PUT" : "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      business_name: params.businessName.trim(),
      settlement_bank: params.bankCode.trim(),
      account_number: cleanAccount,
      percentage_charge: params.percentageCharge,
      primary_contact_email: params.primaryContactEmail,
      description: `Commefy Store Subaccount (${params.tenantId})`,
    }),
  });

  const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<{
    subaccount_code?: string;
    account_name?: string;
    settlement_bank?: string;
    business_name?: string;
  }> | null;

  if (!res.ok || !json?.status || !json.data?.subaccount_code) {
    throw Errors.payment(
      json?.message || "Failed to provision Paystack Subaccount for this bank account.",
    );
  }

  return {
    subaccountCode: json.data.subaccount_code,
    accountName: json.data.account_name || params.businessName,
    bankName: json.data.settlement_bank,
  };
}
