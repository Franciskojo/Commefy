"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/context";
import { getSessionCookie, USER_SESSION_COOKIE } from "@/lib/auth/cookies";
import {
  cancelPendingMfaEnrollment,
  confirmMfaEnrollment,
  disableMfa,
  getMfaStatus,
  regenerateRecoveryCodes,
  startMfaEnrollment,
  type MfaStatusSummary,
} from "@/features/auth/mfa";
import { toPublicError } from "@/lib/errors";

function safeRevalidate(target?: FormDataEntryValue | null) {
  if (typeof target === "string" && target.startsWith("/") && !target.startsWith("//")) {
    revalidatePath(target);
  }
  revalidatePath("/platform/security");
}

export async function startMfaEnrollmentAction(revalidateTarget?: string): Promise<{
  success?: boolean;
  secret?: string;
  qrDataUrl?: string;
  otpauthUri?: string;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const res = await startMfaEnrollment(user._id);
    safeRevalidate(revalidateTarget);
    return {
      success: true,
      secret: res.secret,
      qrDataUrl: res.qrDataUrl,
      otpauthUri: res.otpauthUri,
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function cancelMfaEnrollmentAction(revalidateTarget?: string): Promise<{
  success?: boolean;
  error?: string;
}> {
  try {
    const user = await requireUser();
    await cancelPendingMfaEnrollment(user._id);
    safeRevalidate(revalidateTarget);
    return { success: true };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function confirmMfaEnrollmentAction(formData: FormData): Promise<{
  success?: boolean;
  recoveryCodes?: string[];
  status?: MfaStatusSummary;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const code = (formData.get("code") as string)?.trim() || "";
    const revalidateTarget = formData.get("revalidatePath");
    const sessionToken = (await getSessionCookie(USER_SESSION_COOKIE)) || undefined;

    const { recoveryCodes } = await confirmMfaEnrollment({
      userId: user._id,
      code,
      currentSessionToken: sessionToken,
    });

    const status = await getMfaStatus(user._id);
    safeRevalidate(revalidateTarget);

    return {
      success: true,
      recoveryCodes,
      status,
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function regenerateRecoveryCodesAction(formData: FormData): Promise<{
  success?: boolean;
  recoveryCodes?: string[];
  status?: MfaStatusSummary;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const password = (formData.get("password") as string) || "";
    const code = (formData.get("code") as string)?.trim() || "";
    const revalidateTarget = formData.get("revalidatePath");

    const { recoveryCodes } = await regenerateRecoveryCodes({
      userId: user._id,
      password,
      code,
    });

    const status = await getMfaStatus(user._id);
    safeRevalidate(revalidateTarget);

    return {
      success: true,
      recoveryCodes,
      status,
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function disableMfaAction(formData: FormData): Promise<{
  success?: boolean;
  status?: MfaStatusSummary;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const password = (formData.get("password") as string) || "";
    const code = (formData.get("code") as string)?.trim() || "";
    const revalidateTarget = formData.get("revalidatePath");

    await disableMfa({
      userId: user._id,
      password,
      code,
    });

    const status = await getMfaStatus(user._id);
    safeRevalidate(revalidateTarget);

    return {
      success: true,
      status,
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}
