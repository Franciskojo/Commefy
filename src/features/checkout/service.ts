import "server-only";
import { type ObjectId } from "mongodb";
import { tenantDb } from "@/lib/db/scoped";
import { rawTenantCollection } from "@/lib/db/collections";
import { withTransaction, nextSequence } from "@/lib/db/transaction";
import { computeQuote, type ComputeQuoteInput } from "./pricing";
import { reserveInventory, commitInventory, releaseInventory, restockInventory } from "@/features/inventory/service";
import { assertValidOrderTransition } from "@/features/orders/state-machine";
import { getTenantPaymentCredentials } from "@/lib/payments/factory";
import { randomToken, sha256Hex } from "@/lib/security/crypto";
import { Errors } from "@/lib/errors";
import { recordAudit } from "@/lib/audit";
import { sendEmail } from "@/lib/email/service";
import { formatMoney } from "@/lib/money";
import type { Address, CheckoutPaymentMethod, OrderDoc, OrderStatus, PaymentDoc } from "@/lib/db/types";

export interface CreateOrderInput extends ComputeQuoteInput {
  customerEmail: string;
  customerId?: ObjectId;
  shippingAddress: Address;
  returnUrl: string;
  cancelUrl?: string;
  paymentMethod?: CheckoutPaymentMethod;
  ip?: string;
}

export async function createCheckoutOrder(input: CreateOrderInput): Promise<{
  order: OrderDoc;
  payment: PaymentDoc;
  checkoutUrl?: string;
  accessToken: string;
}> {
  const db = await tenantDb(input.tenantId);
  const settings = await db.storeSettings.findOne({});
  const reservationMinutes = settings?.checkout?.reservationMinutes || 30;

  // 1. Compute authoritative quote
  const quote = await computeQuote(input);

  // 2. Prepare tokens and sequences
  const accessToken = randomToken(32);
  const accessTokenHash = sha256Hex(accessToken);
  const orderNumber = await nextSequence(`tenant:${input.tenantId.toHexString()}:orderNumber`);

  const reservationExpiresAt = new Date(Date.now() + reservationMinutes * 60 * 1000);
  const paymentMethod: CheckoutPaymentMethod = input.paymentMethod === "cod" ? "cod" : "online";

  if (paymentMethod === "cod") {
    if (settings?.checkout?.allowCashOnDelivery === false) {
      throw Errors.validation("Payment on Delivery is not enabled for this store.");
    }
    if (!input.shippingAddress.phone?.trim()) {
      throw Errors.validation("A contact phone number is required for Payment on Delivery orders.");
    }

    const now = new Date();
    const { ObjectId: MongoObjectId } = await import("mongodb");
    const orderId = new MongoObjectId();
    const paymentId = new MongoObjectId();
    const codReference = `cod_${orderId.toHexString()}`;

    const orderDoc: OrderDoc = {
      _id: orderId,
      tenantId: input.tenantId,
      orderNumber,
      customerId: input.customerId,
      email: input.customerEmail.toLowerCase().trim(),
      status: "processing",
      currency: quote.currency,
      items: quote.items,
      subtotal: quote.subtotal,
      discountTotal: quote.discountTotal,
      shippingTotal: quote.shippingTotal,
      taxTotal: quote.taxTotal,
      total: quote.total,
      refundedTotal: 0,
      pricesIncludeTax: quote.pricesIncludeTax,
      discount: quote.appliedDiscount
        ? {
            code: quote.appliedDiscount.code,
            type: quote.appliedDiscount.type,
            value: quote.appliedDiscount.value,
            discountId: quote.appliedDiscount.discountId,
          }
        : undefined,
      shippingAddress: input.shippingAddress,
      shippingMethod: {
        id: quote.selectedShippingMethod?.id || "standard",
        name: quote.selectedShippingMethod?.name || "Standard Shipping",
        amount: quote.shippingTotal,
      },
      taxLines: quote.taxLines,
      payment: {
        provider: "cod",
        method: "cod",
        status: "pending",
        reference: codReference,
        mode: "live",
      },
      reservation: {
        status: "committed",
        expiresAt: now,
      },
      accessTokenHash,
      statusHistory: [
        {
          from: null,
          to: "processing",
          at: now,
          actor: "customer",
          reason: "Order placed with Payment on Delivery",
        },
      ],
      notes: [],
      createdAt: now,
      updatedAt: now,
    };

    const paymentDoc: PaymentDoc = {
      _id: paymentId,
      tenantId: input.tenantId,
      orderId,
      provider: "cod",
      mode: "live",
      reference: codReference,
      amount: quote.total,
      currency: quote.currency,
      status: "pending",
      refundedAmount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await withTransaction(async (session) => {
      const reservationItems = quote.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        quantity: i.quantity,
      }));
      await reserveInventory(
        session,
        input.tenantId,
        reservationItems,
        settings?.inventory?.allowBackorders ?? false,
        orderId,
      );
      await commitInventory(session, input.tenantId, reservationItems, orderId);

      if (quote.appliedDiscount) {
        await db.discounts.updateOne(
          { _id: quote.appliedDiscount.discountId },
          { $inc: { usageCount: 1 } },
          { session },
        );
      }

      const rawOrders = await rawTenantCollection("orders");
      const rawPayments = await rawTenantCollection("payments");
      await rawOrders.insertOne(orderDoc, { session });
      await rawPayments.insertOne(paymentDoc, { session });

      if (input.customerId) {
        const rawCustomers = await rawTenantCollection("customers");
        await rawCustomers.updateOne(
          { _id: input.customerId },
          { $inc: { ordersCount: 1 }, $set: { updatedAt: now } },
          { session },
        );
      }
    });

    const storeName = settings?.storeName || "Store";
    const itemSummary = orderDoc.items
      .map((it) => `- ${it.name} (${it.variantTitle}) x${it.quantity}: ${formatMoney(it.lineTotal, orderDoc.currency)}`)
      .join("\n");
    const codNote = settings?.checkout?.codInstructions?.trim();

    sendEmail({
      to: orderDoc.email,
      subject: `${storeName} — Order Confirmed #${orderDoc.orderNumber} (Pay on Delivery)`,
      text: `Thank you for your order at ${storeName}!\n\nYour order #${orderDoc.orderNumber} is confirmed with Payment on Delivery.\nAmount due on delivery: ${formatMoney(orderDoc.total, orderDoc.currency)}${codNote ? `\n\nDelivery Payment Note: ${codNote}` : ""}\n\nItems:\n${itemSummary}\n\nDelivery to: ${orderDoc.shippingAddress.name}, ${orderDoc.shippingAddress.line1}, ${orderDoc.shippingAddress.city} (${orderDoc.shippingAddress.phone}).`,
    }).catch((err) => console.error("Email send failed:", err));

    if (settings?.contact?.email) {
      sendEmail({
        to: settings.contact.email,
        subject: `New Pay on Delivery Order #${orderDoc.orderNumber} (${formatMoney(orderDoc.total, orderDoc.currency)})`,
        text: `You received a new Payment on Delivery order on ${storeName}!\n\nOrder: #${orderDoc.orderNumber}\nCustomer: ${orderDoc.shippingAddress.name} (${orderDoc.email})\nPhone: ${orderDoc.shippingAddress.phone}\nAddress: ${orderDoc.shippingAddress.line1}, ${orderDoc.shippingAddress.city}, ${orderDoc.shippingAddress.country}\nAmount to collect on delivery: ${formatMoney(orderDoc.total, orderDoc.currency)}\n\nItems:\n${itemSummary}`,
      }).catch(() => {});
    }

    await recordAudit({
      tenantId: input.tenantId,
      category: "commerce",
      action: "order.created",
      outcome: "success",
      actor: {
        type: input.customerId ? "customer" : "anonymous",
        id: input.customerId?.toHexString(),
        email: input.customerEmail,
      },
      target: { type: "order", id: orderId.toHexString() },
      metadata: {
        orderNumber,
        total: quote.total,
        currency: quote.currency,
        paymentMethod: "cod",
      },
      ip: input.ip,
    });

    return {
      order: orderDoc,
      payment: paymentDoc,
      checkoutUrl: undefined,
      accessToken,
    };
  }

  // 3. Obtain payment credentials
  const { provider, credentials } = await getTenantPaymentCredentials(input.tenantId);

  // 4. Atomic transaction: inventory reservation + order creation
  const orderId = new (await import("mongodb")).ObjectId();
  const paymentId = new (await import("mongodb")).ObjectId();

  const initialReference = `sf_${orderId.toHexString()}_${Date.now()}`;

  const orderDoc: OrderDoc = {
    _id: orderId,
    tenantId: input.tenantId,
    orderNumber,
    customerId: input.customerId,
    email: input.customerEmail.toLowerCase().trim(),
    status: "pending_payment",
    currency: quote.currency,
    items: quote.items,
    subtotal: quote.subtotal,
    discountTotal: quote.discountTotal,
    shippingTotal: quote.shippingTotal,
    taxTotal: quote.taxTotal,
    total: quote.total,
    refundedTotal: 0,
    pricesIncludeTax: quote.pricesIncludeTax,
    discount: quote.appliedDiscount
      ? {
          code: quote.appliedDiscount.code,
          type: quote.appliedDiscount.type,
          value: quote.appliedDiscount.value,
          discountId: quote.appliedDiscount.discountId,
        }
      : undefined,
    shippingAddress: input.shippingAddress,
    shippingMethod: {
      id: quote.selectedShippingMethod?.id || "standard",
      name: quote.selectedShippingMethod?.name || "Standard Shipping",
      amount: quote.shippingTotal,
    },
    taxLines: quote.taxLines,
    payment: {
      provider: provider.name as any,
      method: "online",
      status: "pending",
      reference: initialReference,
      mode: credentials.mode,
    },
    reservation: {
      status: "held",
      expiresAt: reservationExpiresAt,
    },
    accessTokenHash,
    statusHistory: [
      {
        from: null,
        to: "pending_payment",
        at: new Date(),
        actor: "customer",
        reason: "Checkout initiated",
      },
    ],
    notes: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const paymentDoc: PaymentDoc = {
    _id: paymentId,
    tenantId: input.tenantId,
    orderId,
    provider: provider.name as any,
    mode: credentials.mode,
    reference: initialReference,
    amount: quote.total,
    currency: quote.currency,
    status: "pending",
    refundedAmount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await withTransaction(async (session) => {
    // Reserve inventory
    const reservationItems = quote.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      quantity: i.quantity,
    }));
    await reserveInventory(
      session,
      input.tenantId,
      reservationItems,
      settings?.inventory?.allowBackorders ?? false,
      orderId,
    );

    // If discount was applied, increment usage count conditionally
    if (quote.appliedDiscount) {
      await db.discounts.updateOne(
        { _id: quote.appliedDiscount.discountId },
        { $inc: { usageCount: 1 } },
        { session },
      );
    }

    // Insert order & payment
    const rawOrders = await rawTenantCollection("orders");
    const rawPayments = await rawTenantCollection("payments");
    await rawOrders.insertOne(orderDoc, { session });
    await rawPayments.insertOne(paymentDoc, { session });
  });

  // 5. Initialize payment with the provider
  let checkoutUrl: string | undefined;
  const returnUrlWithToken = `${input.returnUrl}${input.returnUrl.includes("?") ? "&" : "?"}token=${accessToken}`;
  try {
    const initRes = await provider.initialize(credentials, {
      tenantId: input.tenantId.toHexString(),
      orderId: orderId.toHexString(),
      orderNumber,
      amount: quote.total,
      currency: quote.currency,
      customerEmail: input.customerEmail,
      returnUrl: returnUrlWithToken,
      cancelUrl: input.cancelUrl,
      metadata: { orderId: orderId.toHexString() },
    });

    checkoutUrl = initRes.checkoutUrl;

    await db.orders.updateOne(
      { _id: orderId },
      { $set: { "payment.reference": initRes.reference } },
    );
    await db.payments.updateOne(
      { _id: paymentId },
      {
        $set: {
          reference: initRes.reference,
          checkoutUrl: initRes.checkoutUrl,
          providerTransactionId: initRes.providerTransactionId,
        },
      },
    );
    orderDoc.payment.reference = initRes.reference;
    paymentDoc.reference = initRes.reference;
  } catch (err) {
    // Roll back held inventory & mark uninitialized order cancelled so shopper can fix & retry cleanly
    await withTransaction(async (session) => {
      const reservationItems = quote.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        quantity: i.quantity,
      }));
      await releaseInventory(session, input.tenantId, reservationItems, orderId);
      const rawOrders = await rawTenantCollection("orders");
      const rawPayments = await rawTenantCollection("payments");
      const now = new Date();
      await rawPayments.updateOne(
        { _id: paymentId },
        {
          $set: {
            status: "failed",
            failureReason: err instanceof Error ? err.message : "Initialization failed",
            updatedAt: now,
          },
        },
        { session },
      );
      await rawOrders.updateOne(
        { _id: orderId },
        {
          $set: {
            status: "cancelled",
            "payment.status": "failed",
            "reservation.status": "released",
            cancelReason: "Payment gateway initialization failed",
            cancelledAt: now,
            updatedAt: now,
          },
        },
        { session },
      );
    }).catch((rollbackErr) => console.error("Rollback warning:", rollbackErr));

    throw err;
  }

  await recordAudit({
    tenantId: input.tenantId,
    category: "commerce",
    action: "order.created",
    outcome: "success",
    actor: {
      type: input.customerId ? "customer" : "anonymous",
      id: input.customerId?.toHexString(),
      email: input.customerEmail,
    },
    target: { type: "order", id: orderId.toHexString() },
    metadata: { orderNumber, total: quote.total, currency: quote.currency },
    ip: input.ip,
  });

  return {
    order: orderDoc,
    payment: paymentDoc,
    checkoutUrl,
    accessToken,
  };
}

export async function confirmOrderPayment(params: {
  tenantId: ObjectId;
  reference: string;
}): Promise<{ success: boolean; orderId: ObjectId; alreadyPaid: boolean }> {
  const db = await tenantDb(params.tenantId);

  // 1. Locate the payment record
  const payment = await db.payments.findOne({ reference: params.reference });
  if (!payment) {
    throw Errors.notFound("Payment transaction not found for reference");
  }

  const order = await db.orders.findOne({ _id: payment.orderId });
  if (!order) {
    throw Errors.notFound("Order not found");
  }

  // Idempotency: if already paid, return early safely
  if (order.status === "paid" || order.status === "processing" || order.status === "shipped") {
    return { success: true, orderId: order._id, alreadyPaid: true };
  }

  // 2. Authoritative server verification with the provider
  const { provider, credentials } = await getTenantPaymentCredentials(params.tenantId);
  const verifyRes = await provider.verify(credentials, params.reference);

  if (!verifyRes.verified || verifyRes.status !== "succeeded") {
    await db.payments.updateOne(
      { _id: payment._id },
      { $set: { status: "failed", updatedAt: new Date() } },
    );
    throw Errors.payment("Payment could not be verified by the payment provider");
  }

  // 3. Strict amount and currency verification
  if (
    payment.provider !== "mock" &&
    (verifyRes.amount !== payment.amount || verifyRes.currency !== payment.currency)
  ) {
    await db.orders.updateOne(
      { _id: order._id },
      { $set: { paymentIssue: "amount_mismatch", updatedAt: new Date() } },
    );
    throw Errors.payment("Payment amount or currency mismatch");
  }

  // 4. Atomic transition to paid + inventory commit
  const now = new Date();
  await withTransaction(async (session) => {
    const rawOrders = await rawTenantCollection("orders");
    const rawPayments = await rawTenantCollection("payments");

    await rawPayments.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: "succeeded",
          providerTransactionId: verifyRes.providerTransactionId,
          verifiedAt: now,
          updatedAt: now,
        },
      },
      { session },
    );

    await rawOrders.updateOne(
      { _id: order._id, status: "pending_payment" },
      {
        $set: {
          status: "paid",
          paidAt: now,
          "payment.status": "succeeded",
          "reservation.status": "committed",
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            from: "pending_payment",
            to: "paid",
            at: now,
            actor: "payment_webhook",
            reason: `Payment verified via ${payment.provider}`,
          },
        } as any,
      },
      { session },
    );

    // Commit inventory (reduces onHand and reserved)
    const commitItems = order.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      quantity: i.quantity,
    }));
    await commitInventory(session, params.tenantId, commitItems, order._id);

    // If customer was linked, update total spent
    if (order.customerId) {
      const rawCustomers = await rawTenantCollection("customers");
      await rawCustomers.updateOne(
        { _id: order.customerId },
        {
          $inc: { ordersCount: 1, totalSpent: order.total },
          $set: { updatedAt: now },
        },
        { session },
      );
    }
  });

  // 5. Send confirmation email to customer + paid order alert to store owner asynchronously
  const settings = await db.storeSettings.findOne({});
  const storeName = settings?.storeName || "Store";
  const itemSummary = order.items
    .map((it) => `- ${it.name} (${it.variantTitle}) x${it.quantity}: ${formatMoney(it.lineTotal, order.currency)}`)
    .join("\n");

  sendEmail({
    to: order.email,
    subject: `${storeName} — Order Confirmation #${order.orderNumber}`,
    text: `Thank you for your order at ${storeName}!\n\nYour payment of ${formatMoney(order.total, order.currency)} has been verified.\n\nItems:\n${itemSummary}\n\nDelivery to: ${order.shippingAddress.name}, ${order.shippingAddress.line1}, ${order.shippingAddress.city}.`,
  }).catch((err) => console.error("Email send failed:", err));

  if (settings?.contact?.email) {
    sendEmail({
      to: settings.contact.email,
      subject: `New Paid Order #${order.orderNumber} (${formatMoney(order.total, order.currency)})`,
      text: `You received a new paid order on ${storeName}!\n\nOrder: #${order.orderNumber}\nCustomer: ${order.shippingAddress.name} (${order.email})\nTotal Paid: ${formatMoney(order.total, order.currency)}\n\nItems:\n${itemSummary}`,
    }).catch(() => {});
  }

  // 6. Record audit log
  await recordAudit({
    tenantId: params.tenantId,
    category: "commerce",
    action: "order.paid",
    outcome: "success",
    actor: { type: "system", id: "payment_verifier" },
    target: { type: "order", id: order._id.toHexString() },
    metadata: { reference: params.reference, orderNumber: order.orderNumber, total: order.total },
  });

  return { success: true, orderId: order._id, alreadyPaid: false };
}

export async function reinitializeOrderPayment(params: {
  tenantId: ObjectId;
  orderId: ObjectId;
  returnUrl: string;
  cancelUrl?: string;
}): Promise<{ checkoutUrl: string; reference: string }> {
  const db = await tenantDb(params.tenantId);
  const order = await db.orders.findOne({ _id: params.orderId });
  if (!order) {
    throw Errors.notFound("Order not found");
  }
  if (order.payment.provider === "cod") {
    throw Errors.conflict("Payment on Delivery orders do not require online payment.");
  }
  if (order.status !== "pending_payment") {
    throw Errors.conflict("This order is no longer awaiting payment.");
  }

  const { provider, credentials } = await getTenantPaymentCredentials(params.tenantId);
  const initRes = await provider.initialize(credentials, {
    tenantId: params.tenantId.toHexString(),
    orderId: order._id.toHexString(),
    orderNumber: order.orderNumber,
    amount: order.total,
    currency: order.currency,
    customerEmail: order.email,
    returnUrl: params.returnUrl,
    cancelUrl: params.cancelUrl,
    metadata: { orderId: order._id.toHexString() },
  });

  if (!initRes.checkoutUrl) {
    throw Errors.payment("Payment provider did not return a checkout URL.");
  }

  const now = new Date();
  const paymentId = new (await import("mongodb")).ObjectId();
  const rawPayments = await rawTenantCollection("payments");
  await rawPayments.insertOne({
    _id: paymentId,
    tenantId: params.tenantId,
    orderId: order._id,
    provider: provider.name as any,
    mode: initRes.mode,
    reference: initRes.reference,
    providerTransactionId: initRes.providerTransactionId,
    checkoutUrl: initRes.checkoutUrl,
    amount: order.total,
    currency: order.currency,
    status: "pending",
    refundedAmount: 0,
    createdAt: now,
    updatedAt: now,
  });

  await db.orders.updateOne(
    { _id: order._id },
    {
      $set: {
        "payment.provider": provider.name as any,
        "payment.reference": initRes.reference,
        "payment.mode": initRes.mode,
        updatedAt: now,
      },
    },
  );

  return { checkoutUrl: initRes.checkoutUrl, reference: initRes.reference };
}

export async function collectCodOrderPayment(params: {
  tenantId: ObjectId;
  orderId: ObjectId;
  actorUserId: ObjectId;
  markDelivered?: boolean;
}): Promise<{ orderStatus: OrderStatus }> {
  const db = await tenantDb(params.tenantId);
  const order = await db.orders.findOne({ _id: params.orderId });
  if (!order) {
    throw Errors.notFound("Order not found");
  }
  if (order.payment.provider !== "cod") {
    throw Errors.validation("Only Payment on Delivery orders can be marked as collected manually.");
  }
  if (order.status === "cancelled" || order.status === "refunded") {
    throw Errors.conflict("Cannot collect payment on a cancelled or refunded order.");
  }
  if (order.payment.status === "succeeded") {
    return { orderStatus: order.status };
  }

  const nextStatus: OrderStatus = params.markDelivered === false ? "paid" : "delivered";
  const now = new Date();

  await withTransaction(async (session) => {
    const rawOrders = await rawTenantCollection("orders");
    const rawPayments = await rawTenantCollection("payments");

    await rawPayments.updateOne(
      { tenantId: params.tenantId, orderId: order._id, provider: "cod" },
      {
        $set: {
          status: "succeeded",
          verifiedAt: now,
          updatedAt: now,
        },
      },
      { session },
    );

    await rawOrders.updateOne(
      { tenantId: params.tenantId, _id: order._id },
      {
        $set: {
          status: nextStatus,
          paidAt: now,
          "payment.status": "succeeded",
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            from: order.status,
            to: nextStatus,
            at: now,
            actor: `staff:${params.actorUserId.toHexString()}`,
            reason:
              nextStatus === "delivered"
                ? "Cash / Mobile Money collected on delivery"
                : "Cash / Mobile Money payment collected",
          },
        } as any,
      },
      { session },
    );

    if (order.customerId) {
      const rawCustomers = await rawTenantCollection("customers");
      await rawCustomers.updateOne(
        { _id: order.customerId },
        { $inc: { totalSpent: order.total }, $set: { updatedAt: now } },
        { session },
      );
    }
  });

  await recordAudit({
    tenantId: params.tenantId,
    category: "commerce",
    action: "order.cod_payment_collected",
    outcome: "success",
    actor: { type: "user", id: params.actorUserId.toHexString() },
    target: { type: "order", id: order._id.toHexString() },
    metadata: {
      orderNumber: order.orderNumber,
      total: order.total,
      currency: order.currency,
      nextStatus,
    },
  });

  return { orderStatus: nextStatus };
}

export async function updateMerchantOrderStatus(params: {
  tenantId: ObjectId;
  orderId: ObjectId;
  actorUserId: ObjectId;
  nextStatus: "shipped" | "delivered" | "cancelled";
  reason?: string;
}): Promise<{ orderStatus: OrderStatus }> {
  const db = await tenantDb(params.tenantId);
  const order = await db.orders.findOne({ _id: params.orderId });
  if (!order) {
    throw Errors.notFound("Order not found");
  }

  if (order.status === params.nextStatus) {
    return { orderStatus: order.status };
  }

  try {
    assertValidOrderTransition(order.status, params.nextStatus);
  } catch (err) {
    throw Errors.conflict(
      err instanceof Error ? err.message : "Invalid order status transition.",
    );
  }

  const now = new Date();
  await withTransaction(async (session) => {
    const rawOrders = await rawTenantCollection("orders");
    const rawPayments = await rawTenantCollection("payments");

    const setUpdates: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: now,
    };

    if (params.nextStatus === "cancelled") {
      setUpdates.cancelledAt = now;
      if (params.reason) setUpdates.cancelReason = params.reason;

      if (order.reservation.status === "held") {
        await releaseInventory(
          session,
          params.tenantId,
          order.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          order._id,
        );
        setUpdates["reservation.status"] = "released";
      } else if (
        order.reservation.status === "committed" &&
        order.payment.status !== "succeeded"
      ) {
        await restockInventory(
          session,
          params.tenantId,
          order.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          order._id,
          params.actorUserId,
        );
        setUpdates["reservation.status"] = "released";
      }

      if (order.payment.status === "pending") {
        setUpdates["payment.status"] = "cancelled";
        await rawPayments.updateOne(
          { tenantId: params.tenantId, orderId: order._id, status: "pending" },
          { $set: { status: "cancelled", updatedAt: now } },
          { session },
        );
      }
    }

    await rawOrders.updateOne(
      { tenantId: params.tenantId, _id: order._id },
      {
        $set: setUpdates,
        $push: {
          statusHistory: {
            from: order.status,
            to: params.nextStatus,
            at: now,
            actor: `staff:${params.actorUserId.toHexString()}`,
            reason: params.reason || `Marked as ${params.nextStatus}`,
          },
        } as any,
      },
      { session },
    );
  });

  await recordAudit({
    tenantId: params.tenantId,
    category: "commerce",
    action: "order.status_updated",
    outcome: "success",
    actor: { type: "user", id: params.actorUserId.toHexString() },
    target: { type: "order", id: order._id.toHexString() },
    metadata: {
      orderNumber: order.orderNumber,
      from: order.status,
      to: params.nextStatus,
      reason: params.reason,
    },
  });

  return { orderStatus: params.nextStatus };
}
