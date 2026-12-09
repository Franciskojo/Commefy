"use server";

import { headers } from "next/headers";
import { requestUserPasswordReset } from "@/features/auth/password-reset";
import { getEnv } from "@/lib/env";
import { toPublicError } from "@/lib/errors";

export interface ForgotPasswordState {
  success?: boolean;
  message?: string;
  error?: string;
}

export async function forgotPasswordAction(
  _prevState: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = (formData.get("email") as string)?.trim();
  if (!email) {
    return { error: "Please enter your email address." };
  }

  try {
    const h = await headers();
    const host = h.get("host") || getEnv().PLATFORM_ROOT_DOMAIN || "localhost:3000";
    const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() || (host.includes("localhost") ? "http" : "https");
    const baseUrl = `${proto}://${host}`;
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

    await requestUserPasswordReset({
      email,
      baseUrl,
      ip,
    });

    return {
      success: true,
      message:
        "If an account exists for that email, a password reset link has been sent. Please check your inbox (and spam folder).",
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}
