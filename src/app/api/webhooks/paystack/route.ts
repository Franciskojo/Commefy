import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { getPaymentProvider } from "@/lib/payments/factory";
import { confirmOrderPayment } from "@/features/checkout/service";
import {
  activatePaidSubscription,
  DEFAULT_PLANS,
  ensureDefaultPlans,
  verifySubscriptionPaymentMatch,
} from "@/features/subscriptions/service";
import { sha256Hex, decryptSecret } from "@/lib/security/crypto";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { recordAudit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature") || "";

    const provider = getPaymentProvider("paystack");
    const event = provider.parseWebhookEvent(rawBody);
    if (!event) {
      return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
    }

    const webhooksCol = await platformCollection("webhookEvents");
    const existing = await webhooksCol.findOne({
      provider: { $in: ["paystack", "paystack_billing"] },
      eventId: event.eventId,
    });

    if (existing && existing.status === "processed") {
      return NextResponse.json({ received: true, idempotent: true });
    }

    const env = getEnv();
    const rawData = (event.raw?.data || {}) as Record<string, any>;
    const metadata = (rawData.metadata || {}) as Record<string, any>;

    // Branch A: Platform SaaS Subscription Billing Webhook (pstk_sub_...)
    if (metadata.scope === "billing" || event.reference.startsWith("pstk_sub_")) {
      if (!env.PAYSTACK_SECRET_KEY) {
        return NextResponse.json({ error: "Platform Paystack secret not configured" }, { status: 400 });
      }
      if (!provider.verifyWebhookSignature(rawBody, signature, env.PAYSTACK_SECRET_KEY)) {
        logger.warn("Invalid Paystack billing webhook signature", { reference: event.reference });
        const candidateTenantId =
          typeof metadata.tenantId === "string" && ObjectId.isValid(metadata.tenantId)
            ? new ObjectId(metadata.tenantId)
            : undefined;
        await recordAudit({
          tenantId: candidateTenantId,
          category: "security",
          action: "webhook.signature_rejected",
          outcome: "denied",
          actor: { type: "anonymous" },
          metadata: {
            provider: "paystack",
            scope: "billing",
            reference: event.reference,
            eventType: event.type,
          },
        });
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }

      const tenantIdStr = typeof metadata.tenantId === "string" ? metadata.tenantId : "";
      const planId = typeof metadata.planId === "string" ? metadata.planId : "";
      const tenantObjectId = ObjectId.isValid(tenantIdStr) ? new ObjectId(tenantIdStr) : undefined;

      await webhooksCol.updateOne(
        { provider: "paystack_billing", eventId: event.eventId },
        {
          $setOnInsert: {
            scope: "billing",
            tenantId: tenantObjectId,
            type: event.type,
            status: "processing",
            attempts: 1,
            payloadDigest: sha256Hex(rawBody),
            receivedAt: new Date(),
          },
        },
        { upsert: true },
      );

      if (event.type === "charge.success" && tenantObjectId && planId) {
        await ensureDefaultPlans();
        const plansCol = await platformCollection("subscriptionPlans");
        const targetPlan =
          (await plansCol.findOne({ _id: planId })) ||
          DEFAULT_PLANS.find((p) => p._id === planId);

        if (!targetPlan || targetPlan.priceMonthly <= 0) {
          logger.warn("Paystack billing webhook references unknown plan", { planId, reference: event.reference });
        } else {
          const verifyRes = await provider.verify(
            {
              secretKey: env.PAYSTACK_SECRET_KEY,
              mode: env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "live" : "test",
            },
            event.reference,
          );
          const check = verifySubscriptionPaymentMatch({
            expectedTenantId: tenantObjectId.toHexString(),
            expectedPlanId: targetPlan._id,
            planPriceMonthly: targetPlan.priceMonthly,
            planCurrency: targetPlan.currency,
            verifyResult: verifyRes,
          });
          if (check.ok) {
            await activatePaidSubscription({
              tenantId: tenantObjectId,
              planId: targetPlan._id,
              provider: "paystack",
              reference: event.reference,
              amountPaid: verifyRes.amount,
              currency: verifyRes.currency,
            });
          } else {
            logger.warn("Paystack billing webhook payment mismatch rejected", {
              reference: event.reference,
              reason: check.reason,
            });
          }
        }
      }

      await webhooksCol.updateOne(
        { provider: "paystack_billing", eventId: event.eventId },
        { $set: { status: "processed", processedAt: new Date() } },
      );

      return NextResponse.json({ received: true, scope: "billing" });
    }

    // Branch B: Merchant Storefront Order Webhook
    const rawPayments = await rawTenantCollection("payments");
    const payment = await rawPayments.findOne({ reference: event.reference });
    if (!payment) {
      logger.warn("Paystack webhook reference not found", { reference: event.reference });
      return NextResponse.json({ error: "Reference not found" }, { status: 404 });
    }

    // Verify signature strictly against either platform master key (ONLY for subaccount-split stores)
    // or THIS tenant's own encrypted Paystack Secret Key
    const rawConfigs = await rawTenantCollection("paymentConfigs");
    const config = await rawConfigs.findOne({ tenantId: payment.tenantId });

    const candidateSecrets: string[] = [];
    if (config?.payoutMode === "subaccount" && config.subaccount?.subaccountCode && env.PAYSTACK_SECRET_KEY) {
      candidateSecrets.push(env.PAYSTACK_SECRET_KEY);
    } else {
      if (config?.secretKeyEnc) {
        candidateSecrets.push(
          decryptSecret(config.secretKeyEnc, `tenant:${payment.tenantId.toHexString()}:secretKey`),
        );
      }
      if (config?.webhookSecretEnc) {
        candidateSecrets.push(
          decryptSecret(config.webhookSecretEnc, `tenant:${payment.tenantId.toHexString()}:webhookSecret`),
        );
      }
    }

    if (candidateSecrets.length === 0) {
      return NextResponse.json({ error: "Tenant Paystack credentials not configured" }, { status: 400 });
    }

    const isValid = candidateSecrets.some((sec) =>
      provider.verifyWebhookSignature(rawBody, signature, sec),
    );
    if (!isValid) {
      logger.warn("Invalid Paystack webhook signature rejected", { reference: event.reference });
      await recordAudit({
        tenantId: payment.tenantId,
        category: "security",
        action: "webhook.signature_rejected",
        outcome: "denied",
        actor: { type: "anonymous" },
        metadata: {
          provider: "paystack",
          scope: "store",
          reference: event.reference,
          eventType: event.type,
        },
      });
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    await webhooksCol.updateOne(
      { provider: "paystack", eventId: event.eventId },
      {
        $setOnInsert: {
          scope: "store",
          tenantId: payment.tenantId,
          type: event.type,
          status: "processing",
          attempts: 1,
          payloadDigest: sha256Hex(rawBody),
          receivedAt: new Date(),
        },
      },
      { upsert: true },
    );

    if (event.type === "charge.success") {
      await confirmOrderPayment({
        tenantId: payment.tenantId,
        reference: event.reference,
      });
    }

    await webhooksCol.updateOne(
      { provider: "paystack", eventId: event.eventId },
      { $set: { status: "processed", processedAt: new Date() } },
    );

    return NextResponse.json({ received: true });
  } catch (err: any) {
    logger.error("Paystack webhook processing error", { err: err?.message });
    return NextResponse.json({ error: "Internal processing error" }, { status: 500 });
  }
}
