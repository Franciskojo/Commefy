"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { resetCustomerPassword } from "@/features/auth/password-reset";
import { setFlashAlert } from "@/lib/flash";
import { storeHref } from "@/lib/tenant/urls";
import { getStorefrontBasePathFromHost } from "@/lib/tenant/urls.server";
import { toPublicError } from "@/lib/errors";

export interface CustomerResetState {
  error?: string;
}

export async function customerResetPasswordAction(
  _prevState: CustomerResetState,
  formData: FormData,
): Promise<CustomerResetState> {
  const slug = (formData.get("slug") as string)?.trim() || "";
  const token = (formData.get("token") as string)?.trim() || "";
  const password = (formData.get("password") as string) || "";
  const confirmPassword = (formData.get("confirmPassword") as string) || "";

  if (!slug || !token) {
    return { error: "Missing password reset token. Please click the full link in your email." };
  }
  if (!password || password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  try {
    const tenant = await resolveStorefrontTenant(slug);
    const db = await tenantDb(tenant._id);
    const settings = await db.storeSettings.findOne({});
    const storeName = settings?.storeName || tenant.name;

    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

    await resetCustomerPassword({
      tenantId: tenant._id,
      storeName,
      token,
      newPassword: password,
      ip,
    });

    await setFlashAlert({
      icon: "success",
      title: "Password Updated!",
      text: "You can now sign in with your new password.",
    });
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }

  const h = await headers();
  const basePath = getStorefrontBasePathFromHost(h.get("host"), slug);
  redirect(storeHref(basePath, "/account/login"));
}
