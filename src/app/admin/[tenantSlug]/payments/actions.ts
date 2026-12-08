"use server";

import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { encryptSecret } from "@/lib/security/crypto";
import { verifyPaystackSecretKey } from "@/lib/payments/paystack";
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
      metadata: { provider, mode, updatedSecretKey: Boolean(secretKey) },
    });

    revalidatePath(`/admin/${tenantSlug}/payments`);
    return {
      success: true,
      message:
        provider === "paystack"
          ? `Paystack (${mode.toUpperCase()} mode) verified and saved.`
          : "Payment gateway settings saved.",
    };
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }
}
