import React from "react";
import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { rawTenantCollection } from "@/lib/db/collections";
import { getEnv } from "@/lib/env";
import { CheckoutClient } from "./CheckoutClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Checkout",
  robots: "noindex, nofollow",
};

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await resolveStorefrontTenant(slug);
  const db = await tenantDb(tenant._id);
  const rawConfigs = await rawTenantCollection("paymentConfigs");
  const [settings, config] = await Promise.all([
    db.storeSettings.findOne({}),
    rawConfigs.findOne({ tenantId: tenant._id }),
  ]);

  const env = getEnv();
  const onlinePaymentEnabled = Boolean(
    env.allowMockPayments ||
      (config?.provider === "paystack" &&
        config.payoutMode === "subaccount" &&
        config.subaccount?.subaccountCode &&
        env.PAYSTACK_SECRET_KEY) ||
      config?.secretKeyEnc,
  );
  const allowCashOnDelivery = settings?.checkout?.allowCashOnDelivery !== false;
  const codInstructions = settings?.checkout?.codInstructions || "";

  const currency = settings?.currency || "USD";
  const shippingZones = settings?.shipping?.zones || [];

  return (
    <CheckoutClient
      storeSlug={slug}
      currency={currency}
      shippingZones={shippingZones}
      onlinePaymentEnabled={onlinePaymentEnabled}
      allowCashOnDelivery={allowCashOnDelivery}
      codInstructions={codInstructions}
    />
  );
}
