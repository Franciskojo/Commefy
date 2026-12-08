"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { DEFAULT_PLANS, activatePaidSubscription, ensureDefaultPlans } from "@/features/subscriptions/service";
import { getPaymentProvider } from "@/lib/payments/factory";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { Errors, toPublicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";

export async function upgradeSubscriptionPlanAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const planId = formData.get("planId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return;

  let redirectUrl: string | null = null;

  try {
    const staff = await requireTenantStaff(tenant._id, "billing:manage");
    await ensureDefaultPlans();

    const plansCol = await platformCollection("subscriptionPlans");
    const targetPlan =
      (await plansCol.findOne({ _id: planId })) || DEFAULT_PLANS.find((p) => p._id === planId);
    if (!targetPlan) throw Errors.notFound("Plan not found");

    const env = getEnv();

    // Free downgrade or manual billing mode without Paystack configured
    if (targetPlan.priceMonthly === 0 || !env.PAYSTACK_SECRET_KEY) {
      if (targetPlan.priceMonthly > 0 && env.BILLING_PROVIDER === "paystack") {
        throw Errors.payment("PAYSTACK_SECRET_KEY is required to process subscription upgrades.");
      }

      await activatePaidSubscription({
        tenantId: tenant._id,
        planId: targetPlan._id,
        provider: "manual",
        amountPaid: 0,
        currency: targetPlan.currency,
      });

      await recordAudit({
        tenantId: tenant._id,
        category: "billing",
        action: "subscription.plan_changed",
        outcome: "success",
        actor: { type: "user", id: staff.user._id.toHexString(), email: staff.user.email },
        metadata: { planId: targetPlan._id, provider: "manual" },
      });

      revalidatePath(`/admin/${tenantSlug}/billing`);
      redirectUrl = `/admin/${tenantSlug}/billing?upgraded=${encodeURIComponent(targetPlan.name)}`;
    } else {
      // Paystack Subscription Checkout
      const headerList = await headers();
      const host = headerList.get("host") || env.PLATFORM_ROOT_DOMAIN || "localhost:3000";
      const proto = host.includes("localhost") ? "http" : "https";
      const callbackUrl = `${proto}://${host}/admin/${tenantSlug}/billing?planId=${encodeURIComponent(targetPlan._id)}`;
      const cancelUrl = `${proto}://${host}/admin/${tenantSlug}/billing`;

      const paystack = getPaymentProvider("paystack");
      const mode = env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "live" : "test";
      const subOrderKey = `sub_${tenant._id.toHexString()}_${targetPlan._id}`;

      const initRes = await paystack.initialize(
        {
          publicKey: env.PAYSTACK_PUBLIC_KEY,
          secretKey: env.PAYSTACK_SECRET_KEY,
          webhookSecret: env.PAYSTACK_SECRET_KEY,
          mode,
        },
        {
          tenantId: tenant._id.toHexString(),
          orderId: subOrderKey,
          orderNumber: Date.now(),
          amount: targetPlan.priceMonthly,
          currency: targetPlan.currency,
          customerEmail: staff.user.email,
          returnUrl: callbackUrl,
          cancelUrl,
          metadata: {
            scope: "billing",
            tenantId: tenant._id.toHexString(),
            tenantSlug,
            planId: targetPlan._id,
          },
        },
      );

      if (!initRes.checkoutUrl) {
        throw Errors.payment("Failed to create Paystack billing session.");
      }
      redirectUrl = initRes.checkoutUrl;
    }
  } catch (err) {
    const pub = toPublicError(err);
    redirectUrl = `/admin/${tenantSlug}/billing?error=${encodeURIComponent(pub.body.message)}`;
  }

  if (redirectUrl) {
    redirect(redirectUrl);
  }
}
