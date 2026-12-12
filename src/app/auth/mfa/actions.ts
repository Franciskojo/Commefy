"use server";

import { getSessionCookie, deleteSessionCookie, USER_SESSION_COOKIE } from "@/lib/auth/cookies";
import { validateSession, markSessionMfaVerified, invalidateSession } from "@/lib/auth/session";
import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { decryptSecret, sha256Hex } from "@/lib/security/crypto";
import { verifyTotpCode, verifyAndConsumeRecoveryCode } from "@/lib/auth/totp";
import { Errors, isAppError, toPublicError } from "@/lib/errors";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { recordAudit } from "@/lib/audit";
import { setFlashAlert } from "@/lib/flash";
import { redirect } from "next/navigation";

export async function verifyMfaAction(_prevState: unknown, formData: FormData): Promise<{ error?: string }> {
  const code = (formData.get("code") as string)?.trim();
  const token = await getSessionCookie(USER_SESSION_COOKIE);

  if (!token) {
    return { error: "Session expired. Please sign in again." };
  }

  const session = await validateSession(token);
  if (!session || !session.userId) {
    return { error: "Invalid session. Please sign in again." };
  }

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: session.userId });

  if (!user || !user.mfa?.enabled || !user.mfa.secretEnc) {
    return { error: "MFA is not enabled for this user account" };
  }

  let redirectUrl: string;

  try {
    try {
      await assertRateLimit({
        key: `mfa:session:${sha256Hex(token).slice(0, 16)}`,
        max: 5,
        windowSeconds: 300,
        message: "Too many failed MFA attempts. Please sign in again.",
      });
    } catch (rateErr) {
      await invalidateSession(token);
      await deleteSessionCookie(USER_SESSION_COOKIE);
      throw rateErr;
    }

    const aad = `user:${user._id.toHexString()}:totp`;
    const secret = decryptSecret(user.mfa.secretEnc, aad);

    let isValid = verifyTotpCode(secret, code);

    if (!isValid && code.includes("-")) {
      // Attempt recovery code verification
      const recResult = verifyAndConsumeRecoveryCode(code, user.mfa.recoveryCodeHashes || []);
      if (recResult.valid) {
        isValid = true;
        await usersCol.updateOne(
          { _id: user._id },
          { $set: { "mfa.recoveryCodeHashes": recResult.remainingHashes, updatedAt: new Date() } },
        );
      }
    }

    if (!isValid) {
      await recordAudit({
        category: "security",
        action: "mfa.verify_failed",
        outcome: "denied",
        actor: { type: "user", id: user._id.toHexString(), email: user.email },
      });
      return { error: "Invalid authenticator code or recovery key" };
    }

    await markSessionMfaVerified(token);

    await recordAudit({
      category: "security",
      action: "mfa.verified",
      outcome: "success",
      actor: { type: "user", id: user._id.toHexString(), email: user.email },
    });

    if (user.platformRole) {
      redirectUrl = "/platform";
    } else {
      const membershipsCol = await rawTenantCollection("memberships");
      const membership = await membershipsCol.findOne({ userId: user._id, status: "active" });
      if (membership) {
        const tenantsCol = await platformCollection("tenants");
        const tenant = await tenantsCol.findOne({ _id: membership.tenantId });
        redirectUrl = tenant ? `/admin/${tenant.slug}` : "/auth/register";
      } else {
        redirectUrl = "/auth/register";
      }
    }
    await setFlashAlert({
      icon: "success",
      title: "Identity Verified!",
      text: `Signed in as ${user.name}.`,
    });
  } catch (err) {
    if (isAppError(err) && err.code === "RATE_LIMITED") {
      return { error: err.message };
    }
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }

  redirect(redirectUrl);
}
