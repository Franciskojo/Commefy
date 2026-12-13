import "server-only";
import { type ObjectId } from "mongodb";
import QRCode from "qrcode";
import { platformCollection } from "@/lib/db/collections";
import { verifyPassword } from "@/lib/auth/password";
import { markSessionMfaVerified } from "@/lib/auth/session";
import {
  generateRecoveryCodes,
  generateTotpSecret,
  getTotpUri,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from "@/lib/auth/totp";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { recordAudit } from "@/lib/audit";
import { Errors } from "@/lib/errors";

export interface MfaStatusSummary {
  enabled: boolean;
  enabledAt?: string;
  hasPendingSetup: boolean;
  recoveryCodesRemaining: number;
  email: string;
  name: string;
}

export async function getMfaStatus(userId: ObjectId): Promise<MfaStatusSummary> {
  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: userId });
  if (!user) throw Errors.notFound("User account not found");

  return {
    enabled: Boolean(user.mfa?.enabled),
    enabledAt: user.mfa?.enabledAt
      ? user.mfa.enabledAt instanceof Date
        ? user.mfa.enabledAt.toISOString()
        : new Date(user.mfa.enabledAt).toISOString()
      : undefined,
    hasPendingSetup: Boolean(user.mfa?.pendingSecretEnc),
    recoveryCodesRemaining: user.mfa?.recoveryCodeHashes?.length ?? 0,
    email: user.email,
    name: user.name,
  };
}

export async function startMfaEnrollment(userId: ObjectId): Promise<{
  secret: string;
  qrDataUrl: string;
  otpauthUri: string;
}> {
  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: userId });
  if (!user) throw Errors.notFound("User account not found");
  if (user.mfa?.enabled) {
    throw Errors.conflict("Two-factor authentication is already enabled on your account.");
  }

  const secret = generateTotpSecret();
  const pendingSecretEnc = encryptSecret(secret, `user:${user._id.toHexString()}:totp_pending`);
  const now = new Date();

  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        "mfa.pendingSecretEnc": pendingSecretEnc,
        updatedAt: now,
      },
    },
  );

  const otpauthUri = getTotpUri({
    issuer: "Commefy",
    accountName: user.email,
    secret,
  });

  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  await recordAudit({
    category: "security",
    action: "mfa.enrollment_started",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
  });

  return { secret, qrDataUrl, otpauthUri };
}

export async function cancelPendingMfaEnrollment(userId: ObjectId): Promise<void> {
  const usersCol = await platformCollection("users");
  await usersCol.updateOne(
    { _id: userId },
    {
      $unset: { "mfa.pendingSecretEnc": "" },
      $set: { updatedAt: new Date() },
    },
  );
}

export async function confirmMfaEnrollment(params: {
  userId: ObjectId;
  code: string;
  currentSessionToken?: string;
}): Promise<{ recoveryCodes: string[] }> {
  await assertRateLimit({
    key: `mfa:enroll:${params.userId.toHexString()}`,
    max: 10,
    windowSeconds: 300,
    message: "Too many MFA verification attempts. Please wait 5 minutes and try again.",
  });

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: params.userId });
  if (!user) throw Errors.notFound("User account not found");
  if (user.mfa?.enabled) {
    throw Errors.conflict("Two-factor authentication is already enabled.");
  }
  if (!user.mfa?.pendingSecretEnc) {
    throw Errors.validation("No pending MFA setup found. Please start MFA setup again.");
  }

  const secret = decryptSecret(
    user.mfa.pendingSecretEnc,
    `user:${user._id.toHexString()}:totp_pending`,
  );

  if (!verifyTotpCode(secret, params.code)) {
    await recordAudit({
      category: "security",
      action: "mfa.enrollment_failed",
      outcome: "denied",
      actor: { type: "user", id: user._id.toHexString(), email: user.email },
    });
    throw Errors.validation("Invalid 6-digit authenticator code. Please check your app and try again.");
  }

  // Encrypt under the active login TOTP AAD matching /auth/mfa/actions.ts
  const activeSecretEnc = encryptSecret(secret, `user:${user._id.toHexString()}:totp`);
  const { codes, hashes } = generateRecoveryCodes(10);
  const now = new Date();

  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        "mfa.enabled": true,
        "mfa.secretEnc": activeSecretEnc,
        "mfa.recoveryCodeHashes": hashes,
        "mfa.enabledAt": now,
        updatedAt: now,
      },
      $unset: { "mfa.pendingSecretEnc": "" },
    },
  );

  if (params.currentSessionToken) {
    await markSessionMfaVerified(params.currentSessionToken);
  }

  await recordAudit({
    category: "security",
    action: "mfa.enabled",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
  });

  return { recoveryCodes: codes };
}

export async function regenerateRecoveryCodes(params: {
  userId: ObjectId;
  password: string;
  code: string;
}): Promise<{ recoveryCodes: string[] }> {
  await assertRateLimit({
    key: `mfa:regen:${params.userId.toHexString()}`,
    max: 10,
    windowSeconds: 300,
    message: "Too many attempts. Please wait 5 minutes before trying again.",
  });

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: params.userId });
  if (!user) throw Errors.notFound("User account not found");
  if (!user.mfa?.enabled || !user.mfa.secretEnc) {
    throw Errors.validation("Two-factor authentication is not enabled on this account.");
  }

  const passwordValid = await verifyPassword(params.password, user.passwordHash);
  if (!passwordValid) {
    throw Errors.unauthenticated("Incorrect account password.");
  }

  const secret = decryptSecret(user.mfa.secretEnc, `user:${user._id.toHexString()}:totp`);
  if (!verifyTotpCode(secret, params.code)) {
    throw Errors.validation("Invalid 6-digit authenticator code.");
  }

  const { codes, hashes } = generateRecoveryCodes(10);
  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        "mfa.recoveryCodeHashes": hashes,
        updatedAt: new Date(),
      },
    },
  );

  await recordAudit({
    category: "security",
    action: "mfa.recovery_codes_regenerated",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
  });

  return { recoveryCodes: codes };
}

export async function disableMfa(params: {
  userId: ObjectId;
  password: string;
  code: string;
}): Promise<void> {
  await assertRateLimit({
    key: `mfa:disable:${params.userId.toHexString()}`,
    max: 10,
    windowSeconds: 300,
    message: "Too many attempts. Please wait 5 minutes before trying again.",
  });

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: params.userId });
  if (!user) throw Errors.notFound("User account not found");
  if (!user.mfa?.enabled || !user.mfa.secretEnc) {
    throw Errors.validation("Two-factor authentication is not currently enabled.");
  }

  const passwordValid = await verifyPassword(params.password, user.passwordHash);
  if (!passwordValid) {
    throw Errors.unauthenticated("Incorrect account password.");
  }

  const secret = decryptSecret(user.mfa.secretEnc, `user:${user._id.toHexString()}:totp`);
  let codeValid = verifyTotpCode(secret, params.code);

  if (!codeValid && params.code.includes("-")) {
    const rec = verifyAndConsumeRecoveryCode(params.code, user.mfa.recoveryCodeHashes || []);
    codeValid = rec.valid;
  }

  if (!codeValid) {
    throw Errors.validation("Invalid 6-digit authenticator code or recovery key.");
  }

  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        "mfa.enabled": false,
        "mfa.recoveryCodeHashes": [],
        updatedAt: new Date(),
      },
      $unset: {
        "mfa.secretEnc": "",
        "mfa.pendingSecretEnc": "",
        "mfa.enabledAt": "",
      },
    },
  );

  await recordAudit({
    category: "security",
    action: "mfa.disabled",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
  });
}
