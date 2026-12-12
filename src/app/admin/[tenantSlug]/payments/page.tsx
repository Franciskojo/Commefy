import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { requireTenantStaff } from "@/lib/auth/context";
import { AdminForbiddenCard } from "@/components/admin/AdminForbiddenCard";
import { listPaystackBanks, currencyToPaystackCountry } from "@/lib/payments/paystack";
import { getTrustedStoreOrigin } from "@/lib/security/url";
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

  try {
    await requireTenantStaff(tenant._id, "payment_keys:manage");
  } catch (err: any) {
    if (err?.code === "UNAUTHENTICATED") {
      redirect(`/auth/login?redirect=/admin/${tenantSlug}/payments`);
    }
    return <AdminForbiddenCard tenantSlug={tenantSlug} sectionName="Payouts & Payment Gateway" />;
  }

  const env = getEnv();
  const rawConfigs = await rawTenantCollection("paymentConfigs");
  const config = await rawConfigs.findOne({ tenantId: tenant._id });

  const headerList = await headers();
  const origin = await getTrustedStoreOrigin(headerList.get("host"));
  const webhookUrl = `${origin}/api/webhooks/paystack`;

  const db = await tenantDb(tenant._id);
  const settings = await db.storeSettings.findOne({});
  const initialCountry = currencyToPaystackCountry(settings?.currency);
  const banks = await listPaystackBanks(env.PAYSTACK_SECRET_KEY, initialCountry);

  const defaultProvider: PaymentProviderName = config?.provider || "paystack";
  const initialPayoutMode: "subaccount" | "custom_keys" =
    config?.payoutMode ||
    (config?.secretKeyEnc ? "custom_keys" : "subaccount");

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Payouts &amp; Payment Gateway</h1>
        <p className="text-sm text-slate-500 mt-1">
          Connect your bank account in 1 click for automatic Paystack payouts, or bring your own gateway API keys.
        </p>
      </div>

      <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center gap-3 text-indigo-900 text-sm">
        <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
        <span>
          <strong>Isolated Settlement Guarantee:</strong> Every store settles strictly to its own verified Paystack Subaccount or encrypted API key—funds never mix across stores.
        </span>
      </div>

      <PaymentGatewayForm
        tenantSlug={tenantSlug}
        initialProvider={defaultProvider}
        initialPayoutMode={initialPayoutMode}
        initialMode={config?.mode || "test"}
        initialPublicKey={config?.publicKey || ""}
        hasSecretConfigured={Boolean(config?.secretKeyEnc)}
        hasWebhookConfigured={Boolean(config?.webhookSecretEnc)}
        subaccountEnabledOnPlatform={Boolean(env.PAYSTACK_SECRET_KEY)}
        platformFeePercent={env.PLATFORM_FEE_PERCENT}
        existingSubaccount={config?.subaccount}
        initialCountry={initialCountry}
        banks={banks}
        webhookUrl={webhookUrl}
      />
    </div>
  );
}
