"use server";

import { headers } from "next/headers";
import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { requestCustomerPasswordReset } from "@/features/auth/password-reset";
import { getTrustedStoreOrigin } from "@/lib/security/url";
import { getStorefrontBasePathFromHost } from "@/lib/tenant/urls.server";
import { toPublicError } from "@/lib/errors";

export interface CustomerForgotState {
  success?: boolean;
  message?: string;
  error?: string;
}

export async function customerForgotPasswordAction(
  _prevState: CustomerForgotState,
  formData: FormData,
): Promise<CustomerForgotState> {
  const slug = (formData.get("slug") as string)?.trim() || "";
  const email = (formData.get("email") as string)?.trim() || "";

  if (!slug || !email) {
    return { error: "Please enter your email address." };
  }

  try {
    const tenant = await resolveStorefrontTenant(slug);
    const db = await tenantDb(tenant._id);
    const settings = await db.storeSettings.findOne({});
    const storeName = settings?.storeName || tenant.name;

    const h = await headers();
    const host = h.get("host");
    const baseUrl = await getTrustedStoreOrigin(host);
    const basePath = getStorefrontBasePathFromHost(host, slug);
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

    await requestCustomerPasswordReset({
      tenantId: tenant._id,
      storeSlug: slug,
      storeName,
      email,
      baseUrl,
      basePath,
      ip,
    });

    return {
      success: true,
      message:
        "If an account exists for that email, we have sent a password reset link. Please check your inbox.",
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}
