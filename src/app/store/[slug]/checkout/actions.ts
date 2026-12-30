"use server";

import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { createCheckoutOrder } from "@/features/checkout/service";
import { getCurrentCustomer } from "@/lib/auth/context";
import { parseObjectId } from "@/lib/ids";
import type { CheckoutPaymentMethod } from "@/lib/db/types";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { computeQuote } from "@/features/checkout/pricing";
import { toPublicError } from "@/lib/errors";
import { getTrustedStoreOrigin } from "@/lib/security/url";
import { storeHref } from "@/lib/tenant/urls";
import { getStorefrontBasePathFromHost } from "@/lib/tenant/urls.server";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { getServerActionClientIp } from "@/lib/security/api-guard";

export async function getQuoteAction(params: {
  storeSlug: string;
  items: { productId: string; variantId: string; quantity: number }[];
  discountCode?: string;
  country?: string;
  shippingMethodId?: string;
}) {
  try {
    const tenant = await resolveStorefrontTenant(params.storeSlug);
    const parsedItems = params.items.map((i) => ({
      productId: parseObjectId(i.productId),
      variantId: parseObjectId(i.variantId),
      quantity: i.quantity,
    }));

    const quote = await computeQuote({
      tenantId: tenant._id,
      items: parsedItems,
      discountCode: params.discountCode,
      shippingAddress: params.country
        ? {
            name: "Quote",
            line1: "Quote",
            city: "Quote",
            country: params.country,
          }
        : undefined,
      shippingMethodId: params.shippingMethodId,
    });

    const serializedQuote = {
      ...quote,
      items: quote.items.map((it) => ({
        ...it,
        productId: it.productId.toHexString(),
        variantId: it.variantId.toHexString(),
      })),
      appliedDiscount: quote.appliedDiscount
        ? {
            ...quote.appliedDiscount,
            discountId: quote.appliedDiscount.discountId.toHexString(),
          }
        : undefined,
    };

    return { success: true, quote: serializedQuote };
  } catch (err) {
    const pub = toPublicError(err);
    return { success: false, error: pub.body.message };
  }
}

export async function submitCheckoutAction(params: {
  storeSlug: string;
  email: string;
  name: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode?: string;
  country: string;
  phone?: string;
  shippingMethodId: string;
  discountCode?: string;
  paymentMethod?: CheckoutPaymentMethod;
  items: { productId: string; variantId: string; quantity: number }[];
}): Promise<{ success: boolean; redirectUrl?: string; error?: string }> {
  try {
    const clientIp = await getServerActionClientIp();
    await assertRateLimit({
      key: `sa:checkout:${params.storeSlug}:${clientIp}`,
      max: 10,
      windowSeconds: 600,
      message: "Too many checkout attempts. Please wait a few minutes and try again.",
    });

    const tenant = await resolveStorefrontTenant(params.storeSlug);
    const customer = await getCurrentCustomer(tenant._id);
    const headerList = await headers();
    const host = headerList.get("host");
    const origin = await getTrustedStoreOrigin(host);
    const basePath = getStorefrontBasePathFromHost(host, params.storeSlug);

    const parsedItems = params.items.map((i) => ({
      productId: parseObjectId(i.productId),
      variantId: parseObjectId(i.variantId),
      quantity: i.quantity,
    }));

    const returnUrl = `${origin}${storeHref(basePath, "/orders/confirm")}`;
    const paymentMethod: CheckoutPaymentMethod = params.paymentMethod === "cod" ? "cod" : "online";

    const { order, checkoutUrl, accessToken } = await createCheckoutOrder({
      tenantId: tenant._id,
      customerEmail: params.email,
      customerId: customer?._id,
      items: parsedItems,
      discountCode: params.discountCode,
      shippingMethodId: params.shippingMethodId,
      paymentMethod,
      shippingAddress: {
        name: params.name,
        line1: params.line1,
        line2: params.line2,
        city: params.city,
        region: params.region,
        postalCode: params.postalCode,
        country: params.country.toUpperCase(),
        phone: params.phone,
      },
      returnUrl,
      cancelUrl: `${origin}${storeHref(basePath, "/checkout")}`,
    });

    const targetUrl = checkoutUrl
      ? checkoutUrl
      : `${storeHref(basePath, `/orders/${order._id.toHexString()}`)}?token=${accessToken}`;

    return { success: true, redirectUrl: targetUrl };
  } catch (err) {
    const pub = toPublicError(err);
    return { success: false, error: pub.body.message };
  }
}
