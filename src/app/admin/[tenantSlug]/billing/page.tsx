import React from "react";
import { redirect } from "next/navigation";
import { platformCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import {
  getTenantSubscription,
  DEFAULT_PLANS,
  activatePaidSubscription,
  ensureDefaultPlans,
  verifySubscriptionPaymentMatch,
} from "@/features/subscriptions/service";
import { requireTenantStaff } from "@/lib/auth/context";
import { AdminForbiddenCard } from "@/components/admin/AdminForbiddenCard";
import { getPaymentProvider } from "@/lib/payments/factory";
import { getEnv } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sparkles, Check, CheckCircle2, AlertCircle } from "lucide-react";
import { upgradeSubscriptionPlanAction } from "./actions";

export default async function TenantAdminBillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{
    reference?: string;
    trxref?: string;
    planId?: string;
    upgraded?: string;
    error?: string;
  }>;
}) {
  const { tenantSlug } = await params;
  const query = await searchParams;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return null;

  try {
    await requireTenantStaff(tenant._id, "billing:manage");
  } catch (err: any) {
    if (err?.code === "UNAUTHENTICATED") {
      redirect(`/auth/login?redirect=/admin/${tenantSlug}/billing`);
    }
    return <AdminForbiddenCard tenantSlug={tenantSlug} sectionName="Subscription & Billing" />;
  }

  const env = getEnv();
  const callbackRef = query.reference || query.trxref;

  // Verify Paystack subscription payment on redirect callback
  if (callbackRef && query.planId && env.PAYSTACK_SECRET_KEY) {
    await ensureDefaultPlans();
    const plansCol = await platformCollection("subscriptionPlans");
    const targetPlan =
      (await plansCol.findOne({ _id: query.planId })) ||
      DEFAULT_PLANS.find((p) => p._id === query.planId);

    if (!targetPlan || targetPlan.priceMonthly <= 0) {
      redirect(
        `/admin/${tenantSlug}/billing?error=${encodeURIComponent("Invalid subscription plan.")}`,
      );
    }

    const paystack = getPaymentProvider("paystack");
    const verifyRes = await paystack.verify(
      {
        secretKey: env.PAYSTACK_SECRET_KEY,
        mode: env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "live" : "test",
      },
      callbackRef,
    );

    const check = verifySubscriptionPaymentMatch({
      expectedTenantId: tenant._id.toHexString(),
      expectedPlanId: targetPlan._id,
      planPriceMonthly: targetPlan.priceMonthly,
      planCurrency: targetPlan.currency,
      verifyResult: verifyRes,
    });

    if (check.ok) {
      const activated = await activatePaidSubscription({
        tenantId: tenant._id,
        planId: targetPlan._id,
        provider: "paystack",
        reference: callbackRef,
        amountPaid: verifyRes.amount,
        currency: verifyRes.currency,
      });
      const matchedPlan = DEFAULT_PLANS.find((p) => p._id === activated.planId);
      redirect(
        `/admin/${tenantSlug}/billing?upgraded=${encodeURIComponent(matchedPlan?.name || activated.planId)}`,
      );
    } else {
      redirect(
        `/admin/${tenantSlug}/billing?error=${encodeURIComponent(check.reason || "Paystack payment could not be verified.")}`,
      );
    }
  }

  const db = await tenantDb(tenant._id);
  const { subscription, plan } = await getTenantSubscription(tenant._id);

  const [productCount, staffCount] = await Promise.all([
    db.products.countDocuments({ status: { $ne: "archived" } }),
    db.memberships.countDocuments({ status: { $in: ["active", "invited"] } }),
  ]);

  const productLimit = plan.limits.products;
  const staffLimit = plan.limits.staff;

  const productPercent =
    productLimit === -1 ? 0 : Math.min(100, Math.round((productCount / productLimit) * 100));
  const staffPercent =
    staffLimit === -1 ? 0 : Math.min(100, Math.round((staffCount / staffLimit) * 100));

  const usesPaystackBilling = Boolean(env.PAYSTACK_SECRET_KEY);

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">SaaS Subscription &amp; Limits</h1>
        <p className="text-sm text-slate-500 mt-1">
          Monitor your plan limits, Paystack billing status, and feature entitlements.
        </p>
      </div>

      {query.upgraded && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-sm font-medium">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Your store is now subscribed to the <strong>{query.upgraded}</strong> plan!</span>
        </div>
      )}

      {query.error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-rose-800 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{query.error}</span>
        </div>
      )}

      {/* Current Plan Overview Card */}
      <Card className="bg-gradient-to-br from-indigo-900 to-slate-900 text-white border-0 shadow-xl overflow-hidden relative">
        <div className="absolute top-0 right-0 p-8 opacity-10">
          <Sparkles className="w-48 h-48" />
        </div>
        <CardContent className="p-8 relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                Active Subscription ({subscription.provider.toUpperCase()})
              </span>
              <h2 className="text-3xl font-black mt-1 text-white">{plan.name} Plan</h2>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="success">Active</Badge>
              <span className="text-sm text-indigo-200">
                {plan.priceMonthly === 0 ? "Free Tier" : `${formatMoney(plan.priceMonthly, plan.currency)} / month`}
              </span>
            </div>
          </div>

          {/* Usage Limit Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-white/10">
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-slate-300">Catalog Capacity</span>
                <span className="text-white">
                  {productCount} / {productLimit === -1 ? "Unlimited" : productLimit} products
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    productPercent > 80 ? "bg-amber-400" : "bg-indigo-400"
                  }`}
                  style={{ width: `${productLimit === -1 ? 15 : productPercent}%` }}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-slate-300">Team Seats</span>
                <span className="text-white">
                  {staffCount} / {staffLimit === -1 ? "Unlimited" : staffLimit} accounts
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400 rounded-full transition-all"
                  style={{ width: `${staffLimit === -1 ? 25 : staffPercent}%` }}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Available Plans Upgrade Grid */}
      <div className="space-y-4">
        <h3 className="text-xl font-extrabold text-slate-900 tracking-tight">Available Subscription Tiers</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {DEFAULT_PLANS.map((p) => {
            const isCurrent = p._id === plan._id;
            return (
              <Card
                key={p._id}
                className={`flex flex-col justify-between p-6 ${
                  isCurrent ? "border-2 border-indigo-600 ring-2 ring-indigo-600/10" : ""
                }`}
              >
                <div className="space-y-4">
                  <div className="flex justify-between items-start">
                    <h4 className="font-bold text-lg text-slate-900">{p.name}</h4>
                    {isCurrent && <Badge variant="default">Current</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">{p.description}</p>
                  <p className="text-2xl font-black text-slate-900">
                    {p.priceMonthly === 0 ? "Free" : formatMoney(p.priceMonthly, p.currency)}
                    {p.priceMonthly > 0 && <span className="text-xs font-normal text-slate-500"> /mo</span>}
                  </p>

                  <ul className="space-y-2 text-xs text-slate-600 pt-3 border-t border-slate-100">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      {p.limits.products === -1 ? "Unlimited products" : `Up to ${p.limits.products} products`}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      {p.limits.staff === -1 ? "Unlimited staff" : `Up to ${p.limits.staff} staff accounts`}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      {p.features.customDomain ? "Custom domain support" : "Platform subdomain"}
                    </li>
                  </ul>
                </div>

                <div className="pt-6 mt-4 border-t border-slate-100">
                  {isCurrent ? (
                    <Button variant="outline" disabled className="w-full text-xs font-semibold">
                      Active Plan
                    </Button>
                  ) : (
                    <form action={upgradeSubscriptionPlanAction}>
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="planId" value={p._id} />
                      <Button type="submit" variant="primary" className="w-full text-xs font-semibold">
                        {p.priceMonthly === 0
                          ? "Switch to Free"
                          : usesPaystackBilling
                            ? "Pay with Paystack"
                            : "Upgrade Plan"}
                      </Button>
                    </form>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
