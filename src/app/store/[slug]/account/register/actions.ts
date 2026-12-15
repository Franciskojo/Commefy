"use server";

import { registerCustomer } from "@/features/customers/service";
import { reconcileCartOnLogin } from "@/features/cart/service";
import { platformCollection } from "@/lib/db/collections";
import { toPublicError } from "@/lib/errors";
import { setFlashAlert } from "@/lib/flash";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { getServerActionClientIp } from "@/lib/security/api-guard";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { storeHref } from "@/lib/tenant/urls";
import { getStorefrontBasePathFromHost } from "@/lib/tenant/urls.server";

export async function customerRegisterAction(_prevState: unknown, formData: FormData): Promise<{ error?: string }> {
  const slug = (formData.get("slug") as string)?.trim();
  const name = (formData.get("name") as string)?.trim();
  const email = (formData.get("email") as string)?.trim();
  const password = formData.get("password") as string;
  const marketingOptIn = formData.get("marketingOptIn") === "true";

  if (!slug || !name || !email || !password) {
    return { error: "All required fields must be completed" };
  }

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug, status: "active" });
  if (!tenant) {
    return { error: "Store not found or unavailable" };
  }

  try {
    const clientIp = await getServerActionClientIp();
    await assertRateLimit({
      key: `sa:cust-register:${slug}:${clientIp}`,
      max: 10,
      windowSeconds: 3600,
      message: "Too many registration attempts. Please try again later.",
    });

    const { customer } = await registerCustomer({
      tenantId: tenant._id,
      name,
      email,
      password,
      marketingOptIn,
    });

    const cookieStore = await cookies();
    const cartCookie = cookieStore.get(`sf_cart_${tenant._id.toHexString()}`)?.value;
    if (cartCookie) {
      await reconcileCartOnLogin({
        tenantId: tenant._id,
        anonymousCartToken: cartCookie,
        customerId: customer._id,
      });
    }
    await setFlashAlert({
      icon: "success",
      title: "Account Created!",
      text: `Welcome to ${tenant.name}, ${customer.name}!`,
    });
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }

  const headerList = await headers();
  const basePath = getStorefrontBasePathFromHost(headerList.get("host"), slug);
  redirect(storeHref(basePath, "/account"));
}
