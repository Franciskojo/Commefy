import { describe, it, expect } from "vitest";
import { createResetTokenPair } from "@/features/auth/password-reset";
import { sha256Hex } from "@/lib/security/crypto";

describe("Password Reset Cryptographic Token Generation", () => {
  it("generates CSPRNG reset tokens where only the SHA-256 hash is stored and expires in 30 minutes", () => {
    const fixedNow = new Date("2026-12-09T14:30:00.000Z");
    const pair1 = createResetTokenPair(fixedNow);
    const pair2 = createResetTokenPair(fixedNow);

    expect(pair1.rawToken.length).toBeGreaterThanOrEqual(40);
    expect(pair1.rawToken).not.toBe(pair2.rawToken);
    expect(pair1.tokenHash).toBe(sha256Hex(pair1.rawToken));
    expect(pair1.tokenHash).not.toBe(pair1.rawToken);
    expect(pair1.expiresAt.getTime() - fixedNow.getTime()).toBe(30 * 60 * 1000);
  });
});
