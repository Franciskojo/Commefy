"use server";

import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { requireTenantStaff } from "@/lib/auth/context";
import { encryptSecret } from "@/lib/security/crypto";
import {
  verifyPaystackSecretKey,
  resolvePaystackBankAccount,
  createOrUpdatePaystackSubaccount,
  listPaystackBanks,
  normalizePaystackAccountNumber,
  type PaystackCountry,
} from "@/lib/payments/paystack";
import { recordAudit } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { Errors, toPublicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import type { PaymentProviderName } from "@/lib/db/types";

export interface SavePaymentConfigState {
  success?: boolean;
  message?: string;
  error?: string;
}

export async function connectPaystackSubaccountAction(
  _prevState: SavePaymentConfigState,
  formData: FormData,
): Promise<SavePaymentConfigState> {
  const tenantSlug = formData.get("tenantSlug") as string;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "payment_keys:manage");
    const env = getEnv();

    if (!env.PAYSTACK_SECRET_KEY) {
      throw Errors.payment(
        "Platform PAYSTACK_SECRET_KEY is not configured yet. Add your platform Paystack Secret Key to .env.local / Vercel env vars to enable 1-click merchant bank payouts.",
      );
    }

    const country = ((formData.get("country") as string) || "ghana").toLowerCase() as PaystackCountry;
    const bankCode = ((formData.get("bankCode") as string) || "").trim();
    const rawAccountNumber = normalizePaystackAccountNumber(
      (formData.get("accountNumber") as string) || "",
      bankCode,
    );

    if (!bankCode) {
      throw Errors.validation("Please select your bank or mobile money provider.");
    }
    if (rawAccountNumber.length < 9 || rawAccountNumber.length > 16) {
      throw Errors.validation("Please enter a valid bank account or Mobile Money number (9–16 digits).");
    }

    const db = await tenantDb(tenant._id);
    const settings = await db.storeSettings.findOne({});
    const businessName = settings?.storeName || tenant.name;

    // 1. Resolve bank account / MoMo holder name with Paystack (graceful fallback if bank doesn't support live lookup)
    let resolvedAccountName = businessName;
    try {
      const resolved = await resolvePaystackBankAccount(
        env.PAYSTACK_SECRET_KEY,
        rawAccountNumber,
        bankCode,
      );
      resolvedAccountName = resolved.accountName;
    } catch (resolveErr) {
      // For Nigeria NUBAN accounts, fail fast on invalid account; for other countries (e.g. Ghana/Kenya test mode), allow Paystack /subaccount to validate directly
      if (country === "nigeria") {
        throw resolveErr;
      }
    }

    // 2. Look up readable bank name for selected country
    const banks = await listPaystackBanks(env.PAYSTACK_SECRET_KEY, country);
    const matchedBank = banks.find((b) => b.code === bankCode);

    // 3. Create or update dedicated Paystack Subaccount (`ACCT_xxx`)
    const rawConfigs = await rawTenantCollection("paymentConfigs");
    const existing = await rawConfigs.findOne({ tenantId: tenant._id });

    const percentageCharge = env.PLATFORM_FEE_PERCENT;
    const subRes = await createOrUpdatePaystackSubaccount(env.PAYSTACK_SECRET_KEY, {
      existingSubaccountCode: existing?.subaccount?.subaccountCode,
      businessName,
      bankCode,
      accountNumber: rawAccountNumber,
      percentageCharge,
      primaryContactEmail: settings?.contact?.email || staff.user.email,
      tenantId: tenant._id.toHexString(),
    });

    const masked = `${"*".repeat(Math.max(0, rawAccountNumber.length - 4))}${rawAccountNumber.slice(-4)}`;
    const isLive = env.PAYSTACK_SECRET_KEY.startsWith("sk_live_");

    await rawConfigs.updateOne(
      { tenantId: tenant._id },
      {
        $set: {
          provider: "paystack",
          payoutMode: "subaccount",
          mode: isLive ? "live" : "test",
          subaccount: {
            subaccountCode: subRes.subaccountCode,
            bankCode,
            bankName: matchedBank?.name || subRes.bankName || bankCode,
            accountNumberMasked: masked,
            accountName: subRes.accountName || resolvedAccountName,
            percentageCharge,
          },
          updatedBy: staff.user._id,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          _id: new (await import("mongodb")).ObjectId(),
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );

    await recordAudit({
      tenantId: tenant._id,
      category: "admin",
      action: "payment_subaccount.connected",
      outcome: "success",
      actor: { type: "user", id: staff.user._id.toHexString(), email: staff.user.email },
      metadata: {
        subaccountCode: subRes.subaccountCode,
        bankName: matchedBank?.name || bankCode,
        accountNumberMasked: masked,
        percentageCharge,
      },
    });

    revalidatePath(`/admin/${tenantSlug}/payments`);
    return {
      success: true,
      message: `Bank payout connected! Verified ${subRes.accountName || resolvedAccountName} (${subRes.subaccountCode}).`,
    };
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }
}

export async function savePaymentConfigAction(
  _prevState: SavePaymentConfigState,
  formData: FormData,
): Promise<SavePaymentConfigState> {
  const tenantSlug = formData.get("tenantSlug") as string;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "payment_keys:manage");

    const provider = formData.get("provider") as PaymentProviderName;
    const mode = (formData.get("mode") as "test" | "live") || "test";
    const publicKey = (formData.get("publicKey") as string)?.trim() || undefined;
    const secretKey = (formData.get("secretKey") as string)?.trim();
    const webhookSecret = (formData.get("webhookSecret") as string)?.trim();

    const rawConfigs = await rawTenantCollection("paymentConfigs");
    const existing = await rawConfigs.findOne({ tenantId: tenant._id });

    if (provider === "paystack") {
      if (publicKey && !publicKey.startsWith("pk_test_") && !publicKey.startsWith("pk_live_")) {
        throw Errors.validation("Paystack Public Key must start with pk_test_ or pk_live_.");
      }

      if (secretKey) {
        const expectedPrefix = mode === "live" ? "sk_live_" : "sk_test_";
        if (!secretKey.startsWith(expectedPrefix)) {
          throw Errors.validation(
            `Selected ${mode.toUpperCase()} mode requires a Paystack Secret Key starting with "${expectedPrefix}".`,
          );
        }
        const check = await verifyPaystackSecretKey(secretKey);
        if (!check.valid) {
          throw Errors.validation(check.message || "Invalid Paystack Secret Key.");
        }
      } else if (!existing?.secretKeyEnc) {
        throw Errors.validation("Please enter your store's Paystack Secret Key (sk_test_... or sk_live_...).");
      }
    }

    const updates: Record<string, unknown> = {
      provider,
      payoutMode: "custom_keys",
      mode,
      publicKey,
      updatedBy: staff.user._id,
      updatedAt: new Date(),
    };

    if (secretKey) {
      const aad = `tenant:${tenant._id.toHexString()}:secretKey`;
      updates["secretKeyEnc"] = encryptSecret(secretKey, aad);
    }

    if (webhookSecret) {
      const webhookAad = `tenant:${tenant._id.toHexString()}:webhookSecret`;
      updates["webhookSecretEnc"] = encryptSecret(webhookSecret, webhookAad);
    }

    await rawConfigs.updateOne(
      { tenantId: tenant._id },
      {
        $set: updates,
        $setOnInsert: {
          _id: new (await import("mongodb")).ObjectId(),
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );

    await recordAudit({
      tenantId: tenant._id,
      category: "admin",
      action: "payment_config.updated",
      outcome: "success",
      actor: { type: "user", id: staff.user._id.toHexString(), email: staff.user.email },
      metadata: { provider, payoutMode: "custom_keys", mode, updatedSecretKey: Boolean(secretKey) },
    });

    revalidatePath(`/admin/${tenantSlug}/payments`);
    return {
      success: true,
      message:
        provider === "paystack"
          ? `Custom Paystack API keys (${mode.toUpperCase()} mode) verified and saved.`
          : "Payment gateway settings saved.",
    };
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }
}

export async function saveCodSettingsAction(formData: FormData): Promise<SavePaymentConfigState> {
  const tenantSlug = formData.get("tenantSlug") as string;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "store:update");
    const allowCashOnDelivery = formData.get("allowCashOnDelivery") === "on";
    const rawInstructions = (formData.get("codInstructions") as string | null) ?? "";
    const codInstructions = rawInstructions.trim().slice(0, 300);

    const rawSettings = await rawTenantCollection("storeSettings");
    await rawSettings.updateOne(
      { tenantId: tenant._id },
      {
        $set: {
          "checkout.allowCashOnDelivery": allowCashOnDelivery,
          "checkout.codInstructions": codInstructions,
          updatedAt: new Date(),
        },
      },
    );

    await recordAudit({
      tenantId: tenant._id,
      category: "admin",
      action: "payment.cod_settings_updated",
      outcome: "success",
      actor: { type: "user", id: staff.user._id.toHexString(), email: staff.user.email },
      metadata: { allowCashOnDelivery, hasInstructions: Boolean(codInstructions) },
    });

    revalidatePath(`/admin/${tenantSlug}/payments`);
    revalidatePath(`/store/${tenantSlug}/checkout`);
    return {
      success: true,
      message: allowCashOnDelivery
        ? "Payment on Delivery is enabled on your checkout."
        : "Payment on Delivery has been disabled.",
    };
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }
}
