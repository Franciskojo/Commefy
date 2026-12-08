import React from "react";
import { headers } from "next/headers";
import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { getEnv } from "@/lib/env";
import { ShieldCheck } from "lucide-react";
import { PaymentGatewayForm } from "./PaymentGatewayForm";
import type { PaymentProviderName } from "@/lib/db/types";

export default async function TenantAdminPaymentsPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return null;

  const env = getEnv();
  const rawConfigs = await rawTenantCollection("paymentConfigs");
  const config = await rawConfigs.findOne({ tenantId: tenant._id });

  const headerList = await headers();
  const host = headerList.get("host") || env.PLATFORM_ROOT_DOMAIN || "localhost:3000";
  const proto = host.includes("localhost") ? "http" : "https";
  const webhookUrl = `${proto}://${host}/api/webhooks/paystack`;

  const defaultProvider: PaymentProviderName =
    config?.provider || (env.PAYSTACK_SECRET_KEY ? "paystack" : "paystack");

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Payment Gateway</h1>
        <p className="text-sm text-slate-500 mt-1">
          Accept instant payments via Paystack (Cards, Bank Transfer, USSD, Mobile Money). Secret keys are encrypted at rest with AES-256-GCM.
        </p>
      </div>

      <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center gap-3 text-indigo-900 text-sm">
        <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
        <span>
          <strong>Security Note:</strong> Client browsers never receive secret keys. All Paystack callbacks and HMAC-SHA512 webhooks are verified server-side before committing inventory.
        </span>
      </div>

      <PaymentGatewayForm
        tenantSlug={tenantSlug}
        initialProvider={defaultProvider}
        initialMode={config?.mode || "test"}
        initialPublicKey={config?.publicKey || ""}
        hasSecretConfigured={Boolean(config?.secretKeyEnc)}
        hasWebhookConfigured={Boolean(config?.webhookSecretEnc)}
        webhookUrl={webhookUrl}
      />
    </div>
  );
}
