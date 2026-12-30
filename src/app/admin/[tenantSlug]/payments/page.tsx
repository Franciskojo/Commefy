import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { rawTenantCollection } from "@/lib/db/collections";
import { getTenantBySlug } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { requireTenantStaff } from "@/lib/auth/context";
import { AdminForbiddenCard } from "@/components/admin/AdminForbiddenCard";
import { listPaystackBanks, currencyToPaystackCountry } from "@/lib/payments/paystack";
import { getTrustedStoreOrigin } from "@/lib/security/url";
import { getEnv } from "@/lib/env";
import { ShieldCheck, Truck, Save } from "lucide-react";
import { PaymentGatewayForm } from "./PaymentGatewayForm";
import { saveCodSettingsAction } from "./actions";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SweetForm } from "@/components/ui/sweet-form";
import type { PaymentProviderName } from "@/lib/db/types";

export default async function TenantAdminPaymentsPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const tenant = await getTenantBySlug(tenantSlug);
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

      <Card className="shadow-sm border-slate-200">
        <CardHeader className="flex flex-row items-center gap-3 border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <CardTitle className="text-lg">Payment on Delivery (Cash / Mobile Money on Arrival)</CardTitle>
            <p className="text-xs text-slate-500">
              Let shoppers place orders now and pay cash or Mobile Money when the rider delivers.
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <SweetForm
            action={saveCodSettingsAction}
            successTitle="Delivery Payment Settings Saved!"
            errorTitle="Could Not Save Settings"
            className="space-y-5"
          >
            <input type="hidden" name="tenantSlug" value={tenantSlug} />

            <label className="inline-flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="allowCashOnDelivery"
                defaultChecked={settings?.checkout?.allowCashOnDelivery !== false}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <span className="font-semibold text-slate-900 block">
                  Enable Payment on Delivery at checkout
                </span>
                <span className="text-xs text-slate-500">
                  Customers must enter a reachable phone number. Orders appear in Admin → Orders as Pay on Delivery until you mark them paid &amp; delivered.
                </span>
              </span>
            </label>

            <div>
              <label
                htmlFor="cod-instructions"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Delivery Payment Instructions (Optional)
              </label>
              <textarea
                id="cod-instructions"
                name="codInstructions"
                rows={3}
                maxLength={300}
                defaultValue={settings?.checkout?.codInstructions || ""}
                placeholder="e.g. Please have exact cash or Mobile Money ready for our rider on arrival."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
              />
              <p className="mt-1 text-xs text-slate-500">
                Shown at checkout, on the order confirmation screen, and in confirmation emails.
              </p>
            </div>

            <div className="flex justify-end">
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                <Save className="w-4 h-4 mr-1.5" /> Save Delivery Payment Settings
              </Button>
            </div>
          </SweetForm>
        </CardContent>
      </Card>
    </div>
  );
}
