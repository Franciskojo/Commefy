import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { ObjectId } from "mongodb";
import { resetEnvCache } from "@/lib/env";

const {
  mockSendEmail,
  mockAuthTokensInsertOne,
  mockAuthTokensFindOne,
  mockAuthTokensFindOneAndUpdate,
  mockUsersFindOne,
  mockUsersInsertOne,
  mockTenantsFindOne,
  mockMembershipsFindOne,
  mockMembershipsInsertOne,
  mockMembershipsUpdateOne,
} = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockAuthTokensInsertOne: vi.fn(),
  mockAuthTokensFindOne: vi.fn(),
  mockAuthTokensFindOneAndUpdate: vi.fn(),
  mockUsersFindOne: vi.fn(),
  mockUsersInsertOne: vi.fn(),
  mockTenantsFindOne: vi.fn(),
  mockMembershipsFindOne: vi.fn(),
  mockMembershipsInsertOne: vi.fn(),
  mockMembershipsUpdateOne: vi.fn(),
}));

vi.mock("@/lib/email/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/service")>();
  return {
    ...actual,
    sendEmail: mockSendEmail,
  };
});

vi.mock("@/features/subscriptions/service", () => ({
  assertPlanLimit: vi.fn(async () => {}),
}));

vi.mock("@/lib/security/ratelimit", () => ({
  assertRateLimit: vi.fn(async () => {}),
}));

vi.mock("@/lib/auth/session", () => ({
  createSession: vi.fn(async () => ({
    token: "mock-session-token-123456",
    session: { expiresAt: new Date(Date.now() + 86400_000) },
  })),
}));

vi.mock("@/lib/auth/cookies", () => ({
  USER_SESSION_COOKIE: "sf_session",
  setSessionCookie: vi.fn(async () => {}),
}));

vi.mock("@/lib/audit", () => ({
  recordAudit: vi.fn(async () => {}),
}));

vi.mock("@/lib/db/collections", () => ({
  platformCollection: vi.fn(async (name: string) => {
    if (name === "authTokens") {
      return {
        insertOne: mockAuthTokensInsertOne,
        findOne: mockAuthTokensFindOne,
        findOneAndUpdate: mockAuthTokensFindOneAndUpdate,
      };
    }
    if (name === "users") {
      return {
        findOne: mockUsersFindOne,
        insertOne: mockUsersInsertOne,
      };
    }
    if (name === "tenants") {
      return { findOne: mockTenantsFindOne };
    }
    return {};
  }),
  rawTenantCollection: vi.fn(async (name: string) => {
    if (name === "memberships") {
      return {
        findOne: mockMembershipsFindOne,
        updateOne: mockMembershipsUpdateOne,
      };
    }
    return {};
  }),
}));

vi.mock("@/lib/db/scoped", () => ({
  tenantDb: vi.fn(async () => ({
    memberships: {
      findOne: mockMembershipsFindOne,
      insertOne: mockMembershipsInsertOne,
      updateOne: mockMembershipsUpdateOne,
    },
  })),
}));

import { wrapBrandedEmailHtml } from "@/lib/email/service";
import {
  acceptStaffInvitation,
  formatTenantRole,
  inviteStaffMember,
} from "@/features/staff/service";
import { hashPassword } from "@/lib/auth/password";

describe("Staff Invitation Email & Acceptance Flow", () => {
  beforeAll(() => {
    process.env.APP_URL = "https://commefy.com";
    process.env.PLATFORM_ROOT_DOMAIN = "commefy.com";
    process.env.MONGODB_URI = "mongodb://localhost:27017/commefy_test";
    process.env.AUTH_SECRET = "super-secret-auth-key-at-least-32-chars-long";
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    resetEnvCache();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders branded HTML email with safe http(s) CTA button and blocks javascript: URLs", () => {
    const safeHtml = wrapBrandedEmailHtml(
      "Team Invite",
      "Hello there",
      "Commefy",
      { label: "Accept Invitation", url: "https://commefy.com/auth/invite?token=abc123" },
    );
    expect(safeHtml).toContain("Accept Invitation");
    expect(safeHtml).toContain("https://commefy.com/auth/invite?token=abc123");

    const unsafeHtml = wrapBrandedEmailHtml(
      "Team Invite",
      "Hello there",
      "Commefy",
      { label: "Click Me", url: "javascript:alert(1)" },
    );
    expect(unsafeHtml).not.toContain("javascript:alert(1)");
    expect(unsafeHtml).not.toContain("Click Me");
  });

  it("formats tenant roles cleanly", () => {
    expect(formatTenantRole("manager")).toBe("Store Manager");
    expect(formatTenantRole("catalog_manager")).toBe("Catalog Manager");
    expect(formatTenantRole("order_manager")).toBe("Order Manager");
    expect(formatTenantRole("support")).toBe("Customer Support");
  });

  it("sends staff invite email with absolute APP_URL, store name, inviter name, and HTML button", async () => {
    const tenantId = new ObjectId();
    const inviterId = new ObjectId();

    mockUsersFindOne
      .mockResolvedValueOnce(null) // no existing user for invited email
      .mockResolvedValueOnce({ _id: inviterId, name: "Francis Owner", email: "owner@commefy.com" });
    mockMembershipsFindOne.mockResolvedValueOnce(null);
    mockTenantsFindOne.mockResolvedValueOnce({
      _id: tenantId,
      name: "Kofi Luxury Goods",
      slug: "kofi-luxury",
    });
    mockSendEmail.mockResolvedValueOnce({ success: true });

    const res = await inviteStaffMember({
      tenantId,
      invitedByUserId: inviterId,
      email: "Manager@Example.com",
      role: "manager",
    });

    expect(res.inviteUrl).toMatch(/^https:\/\/commefy\.com\/auth\/invite\?token=.+/);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);

    const emailArg = mockSendEmail.mock.calls[0][0];
    expect(emailArg.to).toBe("manager@example.com");
    expect(emailArg.subject).toContain("Kofi Luxury Goods");
    expect(emailArg.subject).toContain("Commefy");
    expect(emailArg.text).toContain("Francis Owner");
    expect(emailArg.text).toContain("Store Manager");
    expect(emailArg.text).toContain(res.inviteUrl);
    expect(emailArg.html).toContain("Accept Invitation");
    expect(emailArg.html).toContain(res.inviteUrl);
  });

  it("rejects wrong password for an existing user without consuming the invite token", async () => {
    const tenantId = new ObjectId();
    const membershipId = new ObjectId();
    const existingPasswordHash = await hashPassword("CorrectPass#123");

    mockAuthTokensFindOne.mockResolvedValueOnce({
      _id: "hashed",
      type: "invite",
      tenantId,
      membershipId,
      email: "existing@example.com",
      expiresAt: new Date(Date.now() + 60_000),
    });
    mockTenantsFindOne.mockResolvedValueOnce({
      _id: tenantId,
      name: "Kofi Shop",
      slug: "kofi-shop",
      status: "active",
    });
    mockMembershipsFindOne.mockResolvedValueOnce({
      _id: membershipId,
      tenantId,
      role: "manager",
      status: "invited",
    });
    mockUsersFindOne.mockResolvedValueOnce({
      _id: new ObjectId(),
      email: "existing@example.com",
      name: "Existing User",
      status: "active",
      passwordHash: existingPasswordHash,
    });

    await expect(
      acceptStaffInvitation({
        token: "valid_raw_token_longer_than_16_chars",
        password: "WrongPassword!",
      }),
    ).rejects.toThrow(/Incorrect password/);

    expect(mockAuthTokensFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mockMembershipsUpdateOne).not.toHaveBeenCalled();
  });

  it("creates user account and activates membership for a new staff member", async () => {
    const tenantId = new ObjectId();
    const membershipId = new ObjectId();

    mockAuthTokensFindOne.mockResolvedValueOnce({
      _id: "hashed",
      type: "invite",
      tenantId,
      membershipId,
      email: "newstaff@example.com",
      expiresAt: new Date(Date.now() + 60_000),
    });
    mockTenantsFindOne.mockResolvedValueOnce({
      _id: tenantId,
      name: "Kofi Shop",
      slug: "kofi-shop",
      status: "active",
    });
    mockMembershipsFindOne.mockResolvedValueOnce({
      _id: membershipId,
      tenantId,
      role: "catalog_manager",
      status: "invited",
    });
    mockUsersFindOne.mockResolvedValueOnce(null);
    mockAuthTokensFindOneAndUpdate.mockResolvedValueOnce({ _id: "hashed" });

    const result = await acceptStaffInvitation({
      token: "valid_raw_token_longer_than_16_chars",
      name: "Ama Mensah",
      password: "StrongPassword#2026",
    });

    expect(result).toEqual({
      tenantSlug: "kofi-shop",
      tenantName: "Kofi Shop",
      mfaRequired: false,
    });
    expect(mockUsersInsertOne).toHaveBeenCalledTimes(1);
    expect(mockMembershipsUpdateOne).toHaveBeenCalledTimes(1);
  });
});
