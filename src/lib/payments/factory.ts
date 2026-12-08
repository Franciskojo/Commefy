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
 * Resolves the payment provider & decrypted credentials strictly for a specific store (`tenantId`).
 * Never falls back to platform billing keys so merchant funds can never settle into the wrong account.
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

    if (!config.secretKeyEnc) {
      throw Errors.payment("This store has not finished configuring its payment gateway keys.");
    }

    // Tenant-bound Additional Authenticated Data prevents cross-tenant ciphertext reuse
    const aad = `tenant:${tenantId.toHexString()}:secretKey`;
    const secretKey = decryptSecret(config.secretKeyEnc, aad);

    let webhookSecret: string | undefined;
    if (config.webhookSecretEnc) {
      const webhookAad = `tenant:${tenantId.toHexString()}:webhookSecret`;
      webhookSecret = decryptSecret(config.webhookSecretEnc, webhookAad);
    } else if (config.provider === "paystack") {
      // Paystack signs webhooks directly with that merchant's own API Secret Key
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

  // Only allow unconfigured stores to use the local mock simulator in non-production dev/test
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
