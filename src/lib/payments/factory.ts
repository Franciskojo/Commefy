import "server-only";
import { type ObjectId } from "mongodb";
import { rawTenantCollection } from "@/lib/db/collections";
import type { PaymentProviderName } from "@/lib/db/types";
import type { PaymentCredentials, PaymentProvider } from "./types";
import { MockPaymentProvider } from "./mock";
import { PaystackPaymentProvider } from "./paystack";
import { StripePaymentProvider } from "./stripe";
import { decryptSecret } from "@/lib/security/crypto";
import { getEnv } from "@/lib/env";
import { Errors } from "@/lib/errors";

const providers: Record<PaymentProviderName, PaymentProvider> = {
  mock: new MockPaymentProvider(),
  paystack: new PaystackPaymentProvider(),
  stripe: new StripePaymentProvider(),
};

export function getPaymentProvider(name: PaymentProviderName): PaymentProvider {
  const provider = providers[name];
  if (!provider) {
    throw Errors.payment(`Unsupported payment provider: ${name}`);
  }
  return provider;
}

/**
 * Resolves the payment provider & credentials strictly for a specific store (`tenantId`).
 * Supports two isolated Paystack modes:
 * 1) `subaccount`: Uses platform master key + mandatory `ACCT_xxx` subaccount split so Paystack settles directly to the store's bank account while deducting Commefy's platform commission.
 * 2) `custom_keys`: Uses the store's own AES-256-GCM encrypted Paystack/Stripe keys.
 */
export async function getTenantPaymentCredentials(
  tenantId: ObjectId,
): Promise<{ provider: PaymentProvider; credentials: PaymentCredentials }> {
  const env = getEnv();
  const col = await rawTenantCollection("paymentConfigs");
  const config = await col.findOne({ tenantId });

  if (config) {
    if (config.provider === "mock") {
      if (!env.allowMockPayments) {
        throw Errors.payment("Mock payments are disabled in production. Please configure Paystack.");
      }
      return {
        provider: providers.mock,
        credentials: {
          secretKey: env.MOCK_PAYMENT_SECRET || "mock-secret-key-32-chars-long!",
          mode: "test",
        },
      };
    }

    // Mode A: 1-Click Bank Payout via Paystack Subaccount (split settlement)
    if (config.provider === "paystack" && config.payoutMode === "subaccount") {
      if (!config.subaccount?.subaccountCode) {
        throw Errors.payment("Store bank payout account is not linked yet.");
      }
      if (!env.PAYSTACK_SECRET_KEY) {
        throw Errors.payment("Platform Paystack Subaccount engine is not configured.");
      }
      const isLive = env.PAYSTACK_SECRET_KEY.startsWith("sk_live_");
      return {
        provider: providers.paystack,
        credentials: {
          publicKey: env.PAYSTACK_PUBLIC_KEY,
          secretKey: env.PAYSTACK_SECRET_KEY,
          webhookSecret: env.PAYSTACK_SECRET_KEY,
          mode: isLive ? "live" : "test",
          subaccountCode: config.subaccount.subaccountCode,
          bearer: "subaccount",
        },
      };
    }

    // Mode B: Merchant's Own Encrypted API Keys
    if (!config.secretKeyEnc) {
      throw Errors.payment("This store has not finished configuring its payment gateway keys.");
    }

    const aad = `tenant:${tenantId.toHexString()}:secretKey`;
    const secretKey = decryptSecret(config.secretKeyEnc, aad);

    let webhookSecret: string | undefined;
    if (config.webhookSecretEnc) {
      const webhookAad = `tenant:${tenantId.toHexString()}:webhookSecret`;
      webhookSecret = decryptSecret(config.webhookSecretEnc, webhookAad);
    } else if (config.provider === "paystack") {
      webhookSecret = secretKey;
    }

    const provider = getPaymentProvider(config.provider);
    return {
      provider,
      credentials: {
        publicKey: config.publicKey,
        secretKey,
        webhookSecret,
        mode: config.mode,
      },
    };
  }

  if (env.allowMockPayments) {
    return {
      provider: providers.mock,
      credentials: {
        secretKey: env.MOCK_PAYMENT_SECRET || "mock-secret-key-32-chars-long!",
        mode: "test",
      },
    };
  }

  throw Errors.payment("Store payments are not configured yet. Please contact the store owner.");
}
