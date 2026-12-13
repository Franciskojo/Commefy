import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { ObjectId } from "mongodb";
import { resetEnvCache } from "@/lib/env";
import { hashPassword } from "@/lib/auth/password";
import { decryptSecret } from "@/lib/security/crypto";
import { generateTotpCode } from "@/lib/auth/totp";
import type { EncryptedValue } from "@/lib/db/types";

const {
  mockUsersFindOne,
  mockUsersUpdateOne,
  mockAssertRateLimit,
  mockMarkSessionMfaVerified,
  mockRecordAudit,
} = vi.hoisted(() => ({
  mockUsersFindOne: vi.fn(),
  mockUsersUpdateOne: vi.fn(),
  mockAssertRateLimit: vi.fn(async () => {}),
  mockMarkSessionMfaVerified: vi.fn(async () => {}),
  mockRecordAudit: vi.fn(async () => {}),
}));

vi.mock("@/lib/db/collections", () => ({
  platformCollection: vi.fn(async (name: string) => {
    if (name === "users") {
      return {
        findOne: mockUsersFindOne,
        updateOne: mockUsersUpdateOne,
      };
    }
    return {};
  }),
}));

vi.mock("@/lib/security/ratelimit", () => ({
  assertRateLimit: mockAssertRateLimit,
}));

vi.mock("@/lib/auth/session", () => ({
  markSessionMfaVerified: mockMarkSessionMfaVerified,
}));

vi.mock("@/lib/audit", () => ({
  recordAudit: mockRecordAudit,
}));

import {
  confirmMfaEnrollment,
  disableMfa,
  startMfaEnrollment,
} from "@/features/auth/mfa";

describe("MFA Enrollment & Management Service", () => {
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

  it("starts MFA enrollment by storing pending encrypted secret and generating local PNG QR data URI", async () => {
    const userId = new ObjectId();
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      name: "Store Owner",
      status: "active",
    });

    const result = await startMfaEnrollment(userId);

    expect(result.secret).toMatch(/^[A-Z2-7]+$/);
    expect(result.otpauthUri).toContain("otpauth://totp/");
    expect(result.otpauthUri).toContain("Commefy");
    expect(result.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    expect(mockUsersUpdateOne).toHaveBeenCalledTimes(1);
    const updateArg = mockUsersUpdateOne.mock.calls[0][1] as {
      $set: { "mfa.pendingSecretEnc": EncryptedValue };
    };
    const pendingEnc = updateArg.$set["mfa.pendingSecretEnc"];
    expect(decryptSecret(pendingEnc, `user:${userId.toHexString()}:totp_pending`)).toBe(
      result.secret,
    );
  });

  it("rejects invalid code and activates MFA with 10 recovery codes on valid TOTP verification", async () => {
    const userId = new ObjectId();
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      name: "Store Owner",
      status: "active",
    });

    const started = await startMfaEnrollment(userId);
    const pendingEnc = (
      mockUsersUpdateOne.mock.calls[0][1] as {
        $set: { "mfa.pendingSecretEnc": EncryptedValue };
      }
    ).$set["mfa.pendingSecretEnc"];

    // 1. Wrong 6-digit code
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      mfa: { enabled: false, pendingSecretEnc: pendingEnc, recoveryCodeHashes: [] },
    });

    await expect(
      confirmMfaEnrollment({ userId, code: "000000" }),
    ).rejects.toThrow(/Invalid 6-digit/);

    // 2. Valid TOTP code
    mockUsersUpdateOne.mockClear();
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      mfa: { enabled: false, pendingSecretEnc: pendingEnc, recoveryCodeHashes: [] },
    });

    const validCode = generateTotpCode(started.secret);
    const confirmed = await confirmMfaEnrollment({
      userId,
      code: validCode,
      currentSessionToken: "session-token-123456",
    });

    expect(confirmed.recoveryCodes).toHaveLength(10);
    expect(confirmed.recoveryCodes[0]).toMatch(/^[a-f0-9]{4}-[a-f0-9]{4}$/);
    expect(mockMarkSessionMfaVerified).toHaveBeenCalledWith("session-token-123456");

    const activateArg = mockUsersUpdateOne.mock.calls[0][1] as {
      $set: {
        "mfa.enabled": boolean;
        "mfa.secretEnc": EncryptedValue;
        "mfa.recoveryCodeHashes": string[];
      };
    };
    expect(activateArg.$set["mfa.enabled"]).toBe(true);
    expect(activateArg.$set["mfa.recoveryCodeHashes"]).toHaveLength(10);
    expect(
      decryptSecret(activateArg.$set["mfa.secretEnc"], `user:${userId.toHexString()}:totp`),
    ).toBe(started.secret);
  });

  it("requires valid password and TOTP code to disable MFA", async () => {
    const userId = new ObjectId();
    const passwordHash = await hashPassword("MyStrongPassword#1");

    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      status: "active",
    });
    const started = await startMfaEnrollment(userId);
    const pendingEnc = (
      mockUsersUpdateOne.mock.calls[0][1] as {
        $set: { "mfa.pendingSecretEnc": EncryptedValue };
      }
    ).$set["mfa.pendingSecretEnc"];

    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      mfa: { enabled: false, pendingSecretEnc: pendingEnc, recoveryCodeHashes: [] },
    });
    await confirmMfaEnrollment({
      userId,
      code: generateTotpCode(started.secret),
    });

    const activeSecretEnc = (
      mockUsersUpdateOne.mock.calls[1][1] as {
        $set: { "mfa.secretEnc": EncryptedValue };
      }
    ).$set["mfa.secretEnc"];

    // Wrong password rejected
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      passwordHash,
      mfa: { enabled: true, secretEnc: activeSecretEnc, recoveryCodeHashes: [] },
    });

    await expect(
      disableMfa({
        userId,
        password: "WrongPassword!",
        code: generateTotpCode(started.secret),
      }),
    ).rejects.toThrow(/Incorrect account password/);

    // Valid password + TOTP code disables MFA
    mockUsersUpdateOne.mockClear();
    mockUsersFindOne.mockResolvedValueOnce({
      _id: userId,
      email: "owner@example.com",
      passwordHash,
      mfa: { enabled: true, secretEnc: activeSecretEnc, recoveryCodeHashes: [] },
    });

    await disableMfa({
      userId,
      password: "MyStrongPassword#1",
      code: generateTotpCode(started.secret),
    });

    expect(mockUsersUpdateOne).toHaveBeenCalledTimes(1);
    const disableUpdate = mockUsersUpdateOne.mock.calls[0][1] as {
      $set: { "mfa.enabled": boolean };
    };
    expect(disableUpdate.$set["mfa.enabled"]).toBe(false);
  });
});
