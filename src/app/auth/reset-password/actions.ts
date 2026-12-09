"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resetUserPassword } from "@/features/auth/password-reset";
import { setFlashAlert } from "@/lib/flash";
import { toPublicError } from "@/lib/errors";

export interface ResetPasswordState {
  error?: string;
}

export async function resetPasswordAction(
  _prevState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const token = (formData.get("token") as string)?.trim() || "";
  const password = (formData.get("password") as string) || "";
  const confirmPassword = (formData.get("confirmPassword") as string) || "";

  if (!token) {
    return { error: "Missing password reset token. Please open the full link from your email." };
  }
  if (!password || password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

    await resetUserPassword({
      token,
      newPassword: password,
      ip,
    });

    await setFlashAlert({
      icon: "success",
      title: "Password Updated!",
      text: "Your password has been reset. Please sign in with your new password.",
    });
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }

  redirect("/auth/login");
}
