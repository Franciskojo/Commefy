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

export type PaystackCountry = "ghana" | "nigeria" | "kenya" | "south africa";

export interface PaystackBankOption {
  name: string;
  code: string;
  country?: string;
  type?: string;
}

export function currencyToPaystackCountry(currency?: string): PaystackCountry {
  switch ((currency || "").toUpperCase()) {
    case "GHS":
      return "ghana";
    case "KES":
      return "kenya";
    case "ZAR":
      return "south africa";
    case "NGN":
      return "nigeria";
    default:
      return "ghana";
  }
}

export const FALLBACK_GHANA_BANKS: readonly PaystackBankOption[] = [
  { name: "MTN Mobile Money (MoMo)", code: "MTN", country: "ghana", type: "mobile_money" },
  { name: "Telecel Cash (Vodafone)", code: "VOD", country: "ghana", type: "mobile_money" },
  { name: "AT Money (AirtelTigo)", code: "ATL", country: "ghana", type: "mobile_money" },
  { name: "Absa Bank Ghana", code: "GH030100", country: "ghana", type: "ghipss" },
  { name: "Access Bank Ghana", code: "GH280100", country: "ghana", type: "ghipss" },
  { name: "Agricultural Development Bank (ADB)", code: "GH080100", country: "ghana", type: "ghipss" },
  { name: "CalBank", code: "GH140100", country: "ghana", type: "ghipss" },
  { name: "Consolidated Bank Ghana (CBG)", code: "GH340100", country: "ghana", type: "ghipss" },
  { name: "Ecobank Ghana", code: "GH130100", country: "ghana", type: "ghipss" },
  { name: "Fidelity Bank Ghana", code: "GH240100", country: "ghana", type: "ghipss" },
  { name: "First Atlantic Bank", code: "GH170100", country: "ghana", type: "ghipss" },
  { name: "First National Bank Ghana", code: "GH330100", country: "ghana", type: "ghipss" },
  { name: "GCB Bank", code: "GH040100", country: "ghana", type: "ghipss" },
  { name: "Guaranty Trust Bank (GTBank Ghana)", code: "GH230100", country: "ghana", type: "ghipss" },
  { name: "National Investment Bank (NIB)", code: "GH050100", country: "ghana", type: "ghipss" },
  { name: "Prudential Bank", code: "GH180100", country: "ghana", type: "ghipss" },
  { name: "Republic Bank Ghana", code: "GH110100", country: "ghana", type: "ghipss" },
  { name: "Societe Generale Ghana", code: "GH090100", country: "ghana", type: "ghipss" },
  { name: "Stanbic Bank Ghana", code: "GH190100", country: "ghana", type: "ghipss" },
  { name: "Standard Chartered Bank Ghana", code: "GH020100", country: "ghana", type: "ghipss" },
  { name: "United Bank for Africa (UBA Ghana)", code: "GH060100", country: "ghana", type: "ghipss" },
  { name: "Zenith Bank Ghana", code: "GH120100", country: "ghana", type: "ghipss" },
];

export const FALLBACK_NIGERIA_BANKS: readonly PaystackBankOption[] = [
  { name: "Access Bank", code: "044", country: "nigeria" },
  { name: "Citibank Nigeria", code: "023", country: "nigeria" },
  { name: "Ecobank Nigeria", code: "050", country: "nigeria" },
  { name: "Fidelity Bank", code: "070", country: "nigeria" },
  { name: "First Bank of Nigeria", code: "011", country: "nigeria" },
  { name: "First City Monument Bank (FCMB)", code: "214", country: "nigeria" },
  { name: "Globus Bank", code: "00103", country: "nigeria" },
  { name: "Guaranty Trust Bank (GTBank)", code: "058", country: "nigeria" },
  { name: "Keystone Bank", code: "082", country: "nigeria" },
  { name: "Kuda Bank", code: "50211", country: "nigeria" },
  { name: "Moniepoint MFB", code: "50515", country: "nigeria" },
  { name: "OPay Digital Services", code: "999992", country: "nigeria" },
  { name: "PalmPay", code: "999991", country: "nigeria" },
  { name: "Polaris Bank", code: "076", country: "nigeria" },
  { name: "Providus Bank", code: "101", country: "nigeria" },
  { name: "Stanbic IBTC Bank", code: "221", country: "nigeria" },
  { name: "Standard Chartered Bank", code: "068", country: "nigeria" },
  { name: "Sterling Bank", code: "232", country: "nigeria" },
  { name: "Union Bank of Nigeria", code: "032", country: "nigeria" },
  { name: "United Bank For Africa (UBA)", code: "033", country: "nigeria" },
  { name: "Unity Bank", code: "215", country: "nigeria" },
  { name: "Wema Bank", code: "035", country: "nigeria" },
  { name: "Zenith Bank", code: "057", country: "nigeria" },
];

export const FALLBACK_KENYA_BANKS: readonly PaystackBankOption[] = [
  { name: "M-PESA", code: "MPESA", country: "kenya", type: "mobile_money" },
  { name: "Equity Bank Kenya", code: "68", country: "kenya" },
  { name: "KCB Bank Kenya", code: "01", country: "kenya" },
  { name: "Co-operative Bank of Kenya", code: "11", country: "kenya" },
  { name: "NCBA Bank Kenya", code: "07", country: "kenya" },
  { name: "Absa Bank Kenya", code: "03", country: "kenya" },
  { name: "Stanbic Bank Kenya", code: "31", country: "kenya" },
];

export const FALLBACK_SA_BANKS: readonly PaystackBankOption[] = [
  { name: "Standard Bank South Africa", code: "051001", country: "south africa" },
  { name: "First National Bank (FNB)", code: "250655", country: "south africa" },
  { name: "Absa Bank South Africa", code: "632005", country: "south africa" },
  { name: "Nedbank", code: "198765", country: "south africa" },
  { name: "Capitec Bank", code: "470010", country: "south africa" },
];

export function getFallbackBanks(country: PaystackCountry): PaystackBankOption[] {
  switch (country) {
    case "ghana":
      return [...FALLBACK_GHANA_BANKS];
    case "kenya":
      return [...FALLBACK_KENYA_BANKS];
    case "south africa":
      return [...FALLBACK_SA_BANKS];
    default:
      return [...FALLBACK_NIGERIA_BANKS];
  }
}

const GHANA_MOMO_CODES = new Set(["MTN", "VOD", "ATL", "TGO", "ALT"]);

/**
 * Normalizes bank account / Mobile Money numbers before calling Paystack.
 * Converts Ghana international format (`233201234567`) or 9-digit local (`201234567`)
 * into Paystack's expected 10-digit local format (`0201234567`) strictly for MoMo codes.
 */
export function normalizePaystackAccountNumber(accountNumber: string, bankCode: string): string {
  const digits = accountNumber.replace(/\D/g, "");
  if (GHANA_MOMO_CODES.has(bankCode.trim().toUpperCase())) {
    if (digits.length === 12 && digits.startsWith("233")) {
      return `0${digits.slice(3)}`;
    }
    if (digits.length === 9 && !digits.startsWith("0")) {
      return `0${digits}`;
    }
  }
  return digits;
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

async function fetchPaystackBankList(
  secretKey: string,
  url: string,
): Promise<Array<{ name: string; code: string; active?: boolean; type?: string }>> {
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${secretKey}` },
      next: { revalidate: 3600 },
    });
    const json = (await res.json().catch(() => null)) as PaystackApiEnvelope<
      Array<{ name: string; code: string; active?: boolean; type?: string }>
    > | null;
    if (!res.ok || !json?.status || !Array.isArray(json.data)) {
      return [];
    }
    return json.data;
  } catch {
    return [];
  }
}

/**
 * Fetches supported settlement banks (and Mobile Money providers for Ghana/Kenya) from Paystack,
 * falling back gracefully to built-in country bank lists if offline or unconfigured.
 */
export async function listPaystackBanks(
  secretKey?: string,
  country: PaystackCountry = "ghana",
): Promise<PaystackBankOption[]> {
  if (!secretKey) return getFallbackBanks(country);
  try {
    const baseBankUrl = `${BASE_URL}/bank?country=${encodeURIComponent(country)}&use_cursor=false&perPage=100`;
    const needsMobileMoneyFetch = country === "ghana" || country === "kenya";

    const [standardBanks, momoBanks] = await Promise.all([
      fetchPaystackBankList(secretKey, baseBankUrl),
      needsMobileMoneyFetch
        ? fetchPaystackBankList(
            secretKey,
            `${BASE_URL}/bank?country=${encodeURIComponent(country)}&type=mobile_money&use_cursor=false&perPage=100`,
          )
        : Promise.resolve([]),
    ]);

    const merged = [
      ...momoBanks.map((b) => ({ ...b, type: b.type || "mobile_money" })),
      ...standardBanks,
    ];

    if (merged.length === 0) {
      return getFallbackBanks(country);
    }

    const seen = new Set<string>();
    const banks: PaystackBankOption[] = [];
    for (const b of merged) {
      if (b.active === false || !b.code) continue;
      const key = b.code.trim().toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      banks.push({ name: b.name, code: b.code, country, type: b.type });
    }

    if (banks.length === 0) {
      return getFallbackBanks(country);
    }

    return banks.sort((a, b) => {
      // Put Mobile Money at the top for Ghana/Kenya convenience
      const aMomo = a.type === "mobile_money" ? 0 : 1;
      const bMomo = b.type === "mobile_money" ? 0 : 1;
      if (aMomo !== bMomo) return aMomo - bMomo;
      return a.name.localeCompare(b.name);
    });
  } catch {
    return getFallbackBanks(country);
  }
}

/**
 * Resolves a merchant's bank account or Mobile Money number + bank code via Paystack to verify account ownership.
 */
export async function resolvePaystackBankAccount(
  secretKey: string,
  accountNumber: string,
  bankCode: string,
): Promise<{ accountName: string; accountNumber: string }> {
  const cleanAccount = normalizePaystackAccountNumber(accountNumber, bankCode);
  if (cleanAccount.length < 9 || cleanAccount.length > 16) {
    throw Errors.validation("Account or Mobile Money number must be between 9 and 16 digits.");
  }
  if (!bankCode) {
    throw Errors.validation("Please select a settlement bank or mobile money provider.");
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
  const cleanAccount = normalizePaystackAccountNumber(params.accountNumber, params.bankCode);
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
