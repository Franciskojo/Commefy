"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { acceptStaffInvitation } from "@/features/staff/service";
import { setFlashAlert } from "@/lib/flash";
import { toPublicError } from "@/lib/errors";

export interface AcceptInviteState {
  error?: string;
}

export async function acceptInviteAction(
  _prevState: AcceptInviteState,
  formData: FormData,
): Promise<AcceptInviteState> {
  const token = (formData.get("token") as string)?.trim() || "";
  const name = (formData.get("name") as string)?.trim() || "";
  const password = (formData.get("password") as string) || "";
  const confirmPassword = (formData.get("confirmPassword") as string) || "";
  const hasExistingAccount = formData.get("hasExistingAccount") === "true";

  if (!token) {
    return { error: "Missing invitation token. Please open the full link from your email." };
  }

  if (!password) {
    return { error: "Please enter a password." };
  }

  if (!hasExistingAccount && password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  let destination = "/auth/login";

  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || undefined;
    const userAgent = h.get("user-agent") || undefined;

    const result = await acceptStaffInvitation({
      token,
      name: hasExistingAccount ? undefined : name,
      password,
      ip,
      userAgent,
    });

    await setFlashAlert({
      icon: "success",
      title: "Welcome to the Team!",
      text: `Your staff access to ${result.tenantName} is now active.`,
    });

    destination = result.mfaRequired
      ? `/auth/mfa?redirect=${encodeURIComponent(`/admin/${result.tenantSlug}`)}`
      : `/admin/${result.tenantSlug}`;
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }

  redirect(destination);
}
