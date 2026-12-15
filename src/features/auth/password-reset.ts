import "server-only";
import { type ObjectId } from "mongodb";
import { platformCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { hashPassword, validatePasswordStrength } from "@/lib/auth/password";
import { invalidateAllUserSessions, invalidateAllCustomerSessions } from "@/lib/auth/session";
import { randomToken, sha256Hex } from "@/lib/security/crypto";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { sendEmail } from "@/lib/email/service";
import { recordAudit } from "@/lib/audit";
import { storeHref } from "@/lib/tenant/urls";
import { Errors } from "@/lib/errors";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export function createResetTokenPair(now = new Date()): {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const rawToken = randomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);
  return { rawToken, tokenHash, expiresAt };
}

/**
 * Initiates a password reset for a merchant/platform UserDoc.
 * Always succeeds silently for unknown emails to prevent account enumeration.
 */
export async function requestUserPasswordReset(params: {
  email: string;
  baseUrl: string;
  ip?: string;
}): Promise<{ sent: boolean }> {
  const email = params.email.toLowerCase().trim();
  if (!email || !email.includes("@")) {
    throw Errors.validation("Please enter a valid email address.");
  }

  await assertRateLimit({
    key: `pwd_reset:user:${email}`,
    max: 5,
    windowSeconds: 900,
    message: "Too many password reset requests. Please wait 15 minutes and try again.",
  });

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ email });

  if (!user || user.status === "disabled") {
    return { sent: true };
  }

  const tokensCol = await platformCollection("authTokens");
  const now = new Date();
  const { rawToken, tokenHash, expiresAt } = createResetTokenPair(now);

  // Remove prior unused reset tokens for this user
  await tokensCol.deleteMany({
    type: "password_reset",
    userId: user._id,
    usedAt: { $exists: false },
  });

  await tokensCol.insertOne({
    _id: tokenHash,
    type: "password_reset",
    userId: user._id,
    email: user.email,
    createdAt: now,
    expiresAt,
  });

  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const resetUrl = `${cleanBase}/auth/reset-password?token=${encodeURIComponent(rawToken)}`;

  await sendEmail({
    to: user.email,
    subject: "Reset your Commefy password",
    text: `Hi ${user.name},\n\nWe received a request to reset the password for your Commefy account.\n\nClick the link below to choose a new password (valid for 30 minutes):\n${resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
  });

  await recordAudit({
    category: "security",
    action: "user.password_reset_requested",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
    ip: params.ip,
  });

  return { sent: true };
}

/**
 * Atomically consumes a single-use merchant/platform reset token, updates the Argon2id password hash,
 * unlocks the account if locked, and invalidates all active sessions.
 */
export async function resetUserPassword(params: {
  token: string;
  newPassword: string;
  ip?: string;
}): Promise<void> {
  const rawToken = params.token.trim();
  if (!rawToken || rawToken.length < 16) {
    throw Errors.validation("Invalid or expired password reset link.");
  }

  const pwdCheck = validatePasswordStrength(params.newPassword);
  if (!pwdCheck.valid) {
    throw Errors.validation(pwdCheck.message);
  }

  const tokenHash = sha256Hex(rawToken);
  const now = new Date();
  const tokensCol = await platformCollection("authTokens");

  const tokenDoc = await tokensCol.findOneAndUpdate(
    {
      _id: tokenHash,
      type: "password_reset",
      usedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { returnDocument: "after" },
  );

  if (!tokenDoc || !tokenDoc.userId) {
    throw Errors.validation("This password reset link is invalid or has expired. Please request a new one.");
  }

  const usersCol = await platformCollection("users");
  const user = await usersCol.findOne({ _id: tokenDoc.userId });
  if (!user || user.status === "disabled") {
    throw Errors.validation("Account is unavailable.");
  }

  const passwordHash = await hashPassword(params.newPassword);
  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        failedLoginCount: 0,
        updatedAt: now,
      },
      $unset: { lockedUntil: "" },
    },
  );

  await invalidateAllUserSessions(user._id);

  await sendEmail({
    to: user.email,
    subject: "Your Commefy password was changed",
    text: `Hi ${user.name},\n\nYour Commefy account password was just changed. All active sessions have been signed out for your security.\n\nIf you did not perform this change, please reset your password immediately and contact support.`,
  }).catch(() => {});

  await recordAudit({
    category: "security",
    action: "user.password_reset_completed",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email: user.email },
    ip: params.ip,
  });
}

/**
 * Initiates a tenant-scoped password reset for a storefront CustomerDoc.
 */
export async function requestCustomerPasswordReset(params: {
  tenantId: ObjectId;
  storeSlug: string;
  storeName: string;
  email: string;
  baseUrl: string;
  basePath?: string;
  ip?: string;
}): Promise<{ sent: boolean }> {
  const email = params.email.toLowerCase().trim();
  if (!email || !email.includes("@")) {
    throw Errors.validation("Please enter a valid email address.");
  }

  await assertRateLimit({
    key: `pwd_reset:customer:${params.tenantId.toHexString()}:${email}`,
    max: 5,
    windowSeconds: 900,
    message: "Too many password reset requests. Please wait 15 minutes and try again.",
  });

  const db = await tenantDb(params.tenantId);
  const customer = await db.customers.findOne({ email });
  if (!customer || customer.status === "disabled") {
    return { sent: true };
  }

  const tokensCol = await platformCollection("authTokens");
  const now = new Date();
  const { rawToken, tokenHash, expiresAt } = createResetTokenPair(now);

  await tokensCol.deleteMany({
    type: "customer_password_reset",
    tenantId: params.tenantId,
    customerId: customer._id,
    usedAt: { $exists: false },
  });

  await tokensCol.insertOne({
    _id: tokenHash,
    type: "customer_password_reset",
    tenantId: params.tenantId,
    customerId: customer._id,
    email: customer.email,
    createdAt: now,
    expiresAt,
  });

  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const resolvedBase = params.basePath ?? `/store/${params.storeSlug}`;
  const resetUrl = `${cleanBase}${storeHref(resolvedBase, "/account/reset-password")}?token=${encodeURIComponent(rawToken)}`;

  await sendEmail({
    to: customer.email,
    subject: `Reset your ${params.storeName} password`,
    text: `Hi ${customer.name},\n\nWe received a request to reset your customer password on ${params.storeName}.\n\nClick the link below to set a new password (valid for 30 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
  });

  await recordAudit({
    tenantId: params.tenantId,
    category: "security",
    action: "customer.password_reset_requested",
    outcome: "success",
    actor: { type: "customer", id: customer._id.toHexString(), email: customer.email },
    ip: params.ip,
  });

  return { sent: true };
}

/**
 * Atomically consumes a tenant-scoped customer password reset token and updates their password.
 */
export async function resetCustomerPassword(params: {
  tenantId: ObjectId;
  storeName: string;
  token: string;
  newPassword: string;
  ip?: string;
}): Promise<void> {
  const rawToken = params.token.trim();
  if (!rawToken || rawToken.length < 16) {
    throw Errors.validation("Invalid or expired password reset link.");
  }

  const pwdCheck = validatePasswordStrength(params.newPassword);
  if (!pwdCheck.valid) {
    throw Errors.validation(pwdCheck.message);
  }

  const tokenHash = sha256Hex(rawToken);
  const now = new Date();
  const tokensCol = await platformCollection("authTokens");

  const tokenDoc = await tokensCol.findOneAndUpdate(
    {
      _id: tokenHash,
      type: "customer_password_reset",
      tenantId: params.tenantId,
      usedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { returnDocument: "after" },
  );

  if (!tokenDoc || !tokenDoc.customerId) {
    throw Errors.validation("This password reset link is invalid or has expired. Please request a new one.");
  }

  const db = await tenantDb(params.tenantId);
  const customer = await db.customers.findOne({ _id: tokenDoc.customerId });
  if (!customer || customer.status === "disabled") {
    throw Errors.validation("Customer account is unavailable.");
  }

  const passwordHash = await hashPassword(params.newPassword);
  await db.customers.updateOne(
    { _id: customer._id },
    {
      $set: {
        passwordHash,
        failedLoginCount: 0,
        updatedAt: now,
      },
      $unset: { lockedUntil: "" },
    },
  );

  await invalidateAllCustomerSessions(params.tenantId, customer._id);

  await sendEmail({
    to: customer.email,
    subject: `Your ${params.storeName} password was changed`,
    text: `Hi ${customer.name},\n\nYour password on ${params.storeName} has been updated. You can now sign in with your new password.`,
  }).catch(() => {});

  await recordAudit({
    tenantId: params.tenantId,
    category: "security",
    action: "customer.password_reset_completed",
    outcome: "success",
    actor: { type: "customer", id: customer._id.toHexString(), email: customer.email },
    ip: params.ip,
  });
}
