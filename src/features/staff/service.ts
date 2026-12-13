import "server-only";
import { ObjectId } from "mongodb";
import { platformCollection, rawTenantCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import {
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  validatePasswordStrength,
} from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { setSessionCookie, USER_SESSION_COOKIE } from "@/lib/auth/cookies";
import { Errors } from "@/lib/errors";
import { recordAudit } from "@/lib/audit";
import { sendEmail, wrapBrandedEmailHtml } from "@/lib/email/service";
import { randomToken, sha256Hex, hashIp } from "@/lib/security/crypto";
import { assertRateLimit } from "@/lib/security/ratelimit";
import { getTrustedAppOrigin } from "@/lib/security/url";
import { assertPlanLimit } from "@/features/subscriptions/service";
import type { TenantRole, UserDoc } from "@/lib/db/types";

const TENANT_ROLE_LABELS: Record<TenantRole, string> = {
  owner: "Store Owner",
  manager: "Store Manager",
  catalog_manager: "Catalog Manager",
  order_manager: "Order Manager",
  support: "Customer Support",
};

export function formatTenantRole(role: TenantRole): string {
  return TENANT_ROLE_LABELS[role] || role.replace(/_/g, " ");
}

export async function loginUser(params: {
  email: string;
  password: string;
  userAgent?: string;
  ip?: string;
}): Promise<{ user: UserDoc; token: string; mfaRequired: boolean }> {
  const usersCol = await platformCollection("users");
  const email = params.email.toLowerCase().trim();

  const user = await usersCol.findOne({ email });
  if (!user) {
    await verifyDummyPassword();
    throw Errors.unauthenticated("Invalid email or password");
  }

  if (user.status === "disabled") {
    throw Errors.unauthenticated("Your account has been deactivated. Please contact support.");
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    throw Errors.unauthenticated(
      "Account temporarily locked due to consecutive failed attempts. Please try again later.",
    );
  }

  const matches = await verifyPassword(params.password, user.passwordHash);
  if (!matches) {
    const failedCount = (user.failedLoginCount || 0) + 1;
    const lock = failedCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : undefined;

    await usersCol.updateOne(
      { _id: user._id },
      {
        $inc: { failedLoginCount: 1 },
        $set: { lockedUntil: lock, updatedAt: now },
      },
    );

    await recordAudit({
      category: "security",
      action: "user.login_failed",
      outcome: "denied",
      actor: { type: "anonymous", email },
      ip: params.ip,
    });

    throw Errors.unauthenticated("Invalid email or password");
  }

  // Reset lockout count
  await usersCol.updateOne(
    { _id: user._id },
    {
      $set: {
        failedLoginCount: 0,
        lockedUntil: undefined,
        lastLoginAt: now,
        updatedAt: now,
      },
    },
  );

  const mfaRequired = user.mfa?.enabled ?? false;

  const { token, session } = await createSession({
    subject: "user",
    userId: user._id,
    mfaPending: mfaRequired,
    userAgent: params.userAgent,
    ip: params.ip,
  });

  await setSessionCookie(USER_SESSION_COOKIE, token, session.expiresAt);

  await recordAudit({
    category: "security",
    action: "user.login",
    outcome: "success",
    actor: { type: "user", id: user._id.toHexString(), email },
    ip: params.ip,
  });

  return { user, token, mfaRequired };
}

export async function inviteStaffMember(params: {
  tenantId: ObjectId;
  invitedByUserId: ObjectId;
  email: string;
  role: TenantRole;
}): Promise<{ invitationToken: string; inviteUrl: string }> {
  if (params.role === "owner") {
    throw Errors.forbidden("Cannot invite another owner role directly");
  }

  // 1. Enforce SaaS Plan staff account limit
  await assertPlanLimit(params.tenantId, "staff");

  const email = params.email.toLowerCase().trim();
  if (!email || !email.includes("@")) {
    throw Errors.validation("A valid email address is required");
  }

  const db = await tenantDb(params.tenantId);
  const usersCol = await platformCollection("users");
  const existingUser = await usersCol.findOne({ email });

  const duplicateOr: Record<string, unknown>[] = [{ invitedEmail: email }];
  if (existingUser) {
    duplicateOr.push({ userId: existingUser._id });
  }

  const existing = await db.memberships.findOne({
    $or: duplicateOr,
    status: { $in: ["active", "invited"] },
  });

  if (existing) {
    throw Errors.conflict("A staff invitation or membership already exists for this email");
  }

  const tenantsCol = await platformCollection("tenants");
  const [tenant, inviter] = await Promise.all([
    tenantsCol.findOne({ _id: params.tenantId }),
    usersCol.findOne({ _id: params.invitedByUserId }),
  ]);

  const tenantName = tenant?.name || "your store";
  const inviterName = inviter?.name || "A team administrator";
  const roleLabel = formatTenantRole(params.role);

  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const membershipId = new ObjectId();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7); // 7 days

  const authTokensCol = await platformCollection("authTokens");
  await authTokensCol.insertOne({
    _id: tokenHash,
    type: "invite",
    tenantId: params.tenantId,
    membershipId,
    email,
    createdAt: now,
    expiresAt,
  });

  await db.memberships.insertOne({
    _id: membershipId,
    invitedEmail: email,
    role: params.role,
    status: "invited",
    invitedBy: params.invitedByUserId,
    createdAt: now,
    updatedAt: now,
  });

  const inviteUrl = `${getTrustedAppOrigin()}/auth/invite?token=${encodeURIComponent(token)}`;
  const subject = `You're invited to join ${tenantName} on Commefy`;
  const text = `Hi there,\n\n${inviterName} has invited you to join the ${tenantName} team as a ${roleLabel} on Commefy.\n\nUse the invitation link below to accept and finish setting up your access (valid for 7 days):\n${inviteUrl}\n\nIf you weren't expecting this invitation, you can safely ignore this email.`;
  const html = wrapBrandedEmailHtml(subject, text, "Commefy", {
    label: "Accept Invitation",
    url: inviteUrl,
  });

  await sendEmail({
    to: email,
    subject,
    text,
    html,
  });

  await recordAudit({
    tenantId: params.tenantId,
    category: "admin",
    action: "staff.invited",
    outcome: "success",
    actor: { type: "user", id: params.invitedByUserId.toHexString(), email: inviter?.email },
    target: { type: "user", id: email },
    metadata: { role: params.role, roleLabel, tenantSlug: tenant?.slug },
  });

  return { invitationToken: token, inviteUrl };
}

export type StaffInviteDetailsResult =
  | {
      valid: true;
      email: string;
      role: TenantRole;
      roleLabel: string;
      tenantName: string;
      tenantSlug: string;
      hasExistingAccount: boolean;
      expiresAt: string;
    }
  | {
      valid: false;
      reason: string;
    };

export async function getStaffInviteDetails(rawToken: string): Promise<StaffInviteDetailsResult> {
  const cleanToken = rawToken.trim();
  if (!cleanToken || cleanToken.length < 16) {
    return { valid: false, reason: "Invalid or missing invitation link." };
  }

  const tokenHash = sha256Hex(cleanToken);
  const authTokensCol = await platformCollection("authTokens");
  const tokenDoc = await authTokensCol.findOne({ _id: tokenHash, type: "invite" });

  if (!tokenDoc) {
    return { valid: false, reason: "This invitation link was not found or has expired." };
  }
  if (tokenDoc.usedAt) {
    return { valid: false, reason: "This invitation link has already been used." };
  }
  if (tokenDoc.expiresAt <= new Date()) {
    return { valid: false, reason: "This invitation link has expired. Please ask your store owner for a new invite." };
  }
  if (!tokenDoc.tenantId || !tokenDoc.membershipId || !tokenDoc.email) {
    return { valid: false, reason: "This invitation link is incomplete or invalid." };
  }

  const [tenantsCol, membershipsCol, usersCol] = await Promise.all([
    platformCollection("tenants"),
    rawTenantCollection("memberships"),
    platformCollection("users"),
  ]);

  const [tenant, membership, existingUser] = await Promise.all([
    tenantsCol.findOne({ _id: tokenDoc.tenantId }),
    membershipsCol.findOne({
      _id: tokenDoc.membershipId,
      tenantId: tokenDoc.tenantId,
      status: "invited",
    }),
    usersCol.findOne({ email: tokenDoc.email.toLowerCase().trim() }),
  ]);

  if (!tenant || tenant.status !== "active") {
    return { valid: false, reason: "The store associated with this invitation is no longer active." };
  }
  if (!membership) {
    return { valid: false, reason: "This invitation is no longer pending (it may have been accepted or revoked)." };
  }

  return {
    valid: true,
    email: tokenDoc.email.toLowerCase().trim(),
    role: membership.role,
    roleLabel: formatTenantRole(membership.role),
    tenantName: tenant.name,
    tenantSlug: tenant.slug,
    hasExistingAccount: Boolean(existingUser),
    expiresAt: tokenDoc.expiresAt.toISOString(),
  };
}

export async function acceptStaffInvitation(params: {
  token: string;
  name?: string;
  password: string;
  ip?: string;
  userAgent?: string;
}): Promise<{
  tenantSlug: string;
  tenantName: string;
  mfaRequired: boolean;
}> {
  await assertRateLimit({
    key: `invite_accept:${hashIp(params.ip) || "unknown"}`,
    max: 15,
    windowSeconds: 900,
    message: "Too many invitation acceptance attempts. Please wait 15 minutes and try again.",
  });

  const cleanToken = params.token.trim();
  if (!cleanToken || cleanToken.length < 16) {
    throw Errors.validation("Invalid or missing invitation token.");
  }

  const now = new Date();
  const tokenHash = sha256Hex(cleanToken);
  const authTokensCol = await platformCollection("authTokens");
  const tokenDoc = await authTokensCol.findOne({ _id: tokenHash, type: "invite" });

  if (!tokenDoc || tokenDoc.usedAt || tokenDoc.expiresAt <= now) {
    throw Errors.validation("This invitation link is invalid, expired, or has already been used.");
  }
  if (!tokenDoc.tenantId || !tokenDoc.membershipId || !tokenDoc.email) {
    throw Errors.validation("Invitation token payload is incomplete.");
  }

  const email = tokenDoc.email.toLowerCase().trim();
  const [tenantsCol, membershipsCol, usersCol] = await Promise.all([
    platformCollection("tenants"),
    rawTenantCollection("memberships"),
    platformCollection("users"),
  ]);

  const [tenant, membership, existingUser] = await Promise.all([
    tenantsCol.findOne({ _id: tokenDoc.tenantId }),
    membershipsCol.findOne({
      _id: tokenDoc.membershipId,
      tenantId: tokenDoc.tenantId,
      status: "invited",
    }),
    usersCol.findOne({ email }),
  ]);

  if (!tenant || tenant.status !== "active") {
    throw Errors.notFound("The store associated with this invitation is no longer active.");
  }
  if (!membership) {
    throw Errors.validation("This invitation has already been accepted or revoked.");
  }

  // Validate identity / credentials BEFORE consuming the single-use invite token
  if (existingUser) {
    if (existingUser.status === "disabled") {
      throw Errors.forbidden("Your account has been deactivated. Please contact support.");
    }
    const matches = await verifyPassword(params.password, existingUser.passwordHash);
    if (!matches) {
      throw Errors.unauthenticated(
        "Incorrect password for your existing Commefy account. Please enter your current password.",
      );
    }
  } else {
    const cleanName = params.name?.trim() || "";
    if (cleanName.length < 2) {
      throw Errors.validation("Please enter your full name (at least 2 characters).");
    }
    const pwdCheck = validatePasswordStrength(params.password);
    if (!pwdCheck.valid) {
      throw Errors.validation(pwdCheck.message);
    }
  }

  // Atomically mark invite token as consumed
  const consumedToken = await authTokensCol.findOneAndUpdate(
    {
      _id: tokenHash,
      type: "invite",
      usedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
  );

  if (!consumedToken) {
    throw Errors.validation("This invitation has already been used or expired.");
  }

  let targetUser: UserDoc;
  if (existingUser) {
    targetUser = existingUser;
  } else {
    const passwordHash = await hashPassword(params.password);
    const newUserDoc: UserDoc = {
      _id: new ObjectId(),
      email,
      name: params.name!.trim(),
      passwordHash,
      status: "active",
      failedLoginCount: 0,
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await usersCol.insertOne(newUserDoc);
    targetUser = newUserDoc;
  }

  await membershipsCol.updateOne(
    { _id: membership._id, tenantId: tenant._id, status: "invited" },
    {
      $set: {
        userId: targetUser._id,
        status: "active",
        acceptedAt: now,
        updatedAt: now,
      },
    },
  );

  const mfaRequired = targetUser.mfa?.enabled ?? false;
  const { token: sessionToken, session } = await createSession({
    subject: "user",
    userId: targetUser._id,
    mfaPending: mfaRequired,
    userAgent: params.userAgent,
    ip: params.ip,
  });

  await setSessionCookie(USER_SESSION_COOKIE, sessionToken, session.expiresAt);

  await recordAudit({
    tenantId: tenant._id,
    category: "admin",
    action: "staff.invite_accepted",
    outcome: "success",
    actor: { type: "user", id: targetUser._id.toHexString(), email },
    target: { type: "membership", id: membership._id.toHexString() },
    metadata: {
      role: membership.role,
      existingAccount: Boolean(existingUser),
    },
    ip: params.ip,
  });

  return {
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
    mfaRequired,
  };
}

export async function removeStaffMember(params: {
  tenantId: ObjectId;
  actorUserId: ObjectId;
  membershipId: ObjectId;
}): Promise<void> {
  const db = await tenantDb(params.tenantId);
  const membership = await db.memberships.findOne({ _id: params.membershipId });

  if (!membership) throw Errors.notFound("Staff membership not found");
  if (membership.role === "owner") {
    throw Errors.forbidden("Store owner account cannot be removed");
  }

  await db.memberships.updateOne(
    { _id: params.membershipId },
    { $set: { status: "revoked", revokedAt: new Date() } },
  );

  // If user has an active session, invalidate sessions for security
  if (membership.userId) {
    const { invalidateAllUserSessions } = await import("@/lib/auth/session");
    await invalidateAllUserSessions(membership.userId);
  }

  await recordAudit({
    tenantId: params.tenantId,
    category: "admin",
    action: "staff.removed",
    outcome: "success",
    actor: { type: "user", id: params.actorUserId.toHexString() },
    target: { type: "membership", id: params.membershipId.toHexString() },
  });
}
