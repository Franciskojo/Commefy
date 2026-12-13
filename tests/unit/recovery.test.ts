import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { ObjectId } from "mongodb";
import {
  computeSha256,
  deserializeCollectionEjson,
  serializeCollectionEjson,
  verifyBackupPayload,
} from "@/lib/recovery/backup";
import { resetEnvCache } from "@/lib/env";

const {
  mockPingCommand,
  mockProductsFindOne,
  mockProductsUpdateOne,
  mockAssertPlanLimit,
  mockRecordAudit,
} = vi.hoisted(() => ({
  mockPingCommand: vi.fn(),
  mockProductsFindOne: vi.fn(),
  mockProductsUpdateOne: vi.fn(),
  mockAssertPlanLimit: vi.fn(async () => {}),
  mockRecordAudit: vi.fn(async () => {}),
}));

vi.mock("@/lib/db/client", () => ({
  getDb: vi.fn(async () => ({
    command: mockPingCommand,
  })),
  closeMongo: vi.fn(async () => {}),
}));

vi.mock("@/lib/db/scoped", () => ({
  tenantDb: vi.fn(async () => ({
    products: {
      findOne: mockProductsFindOne,
      updateOne: mockProductsUpdateOne,
    },
  })),
}));

vi.mock("@/features/subscriptions/service", () => ({
  assertPlanLimit: mockAssertPlanLimit,
}));

vi.mock("@/lib/audit", () => ({
  recordAudit: mockRecordAudit,
}));

import { GET as healthGet } from "@/app/api/health/route";
import { restoreProduct } from "@/features/products/service";

describe("Production Recoverability & Resilience", () => {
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

  it("round-trips ObjectId, Date, and nested documents losslessly via EJSON gzip", () => {
    const id1 = new ObjectId();
    const id2 = new ObjectId();
    const createdAt = new Date("2026-12-13T10:00:00.000Z");

    const docs = [
      {
        _id: id1,
        tenantId: id2,
        name: "Shea Butter Balm",
        priceMin: 2500,
        active: true,
        tags: ["skincare", "organic"],
        createdAt,
      },
    ];

    const gz = serializeCollectionEjson(docs);
    const sha = computeSha256(gz);

    expect(verifyBackupPayload(gz, sha)).toBe(true);

    // Tamper one byte -> verification must fail
    const tampered = Buffer.from(gz);
    tampered[tampered.length - 1] = tampered[tampered.length - 1] ^ 0xff;
    expect(verifyBackupPayload(tampered, sha)).toBe(false);
    expect(verifyBackupPayload(gz, "short-bad-hash")).toBe(false);

    const restored = deserializeCollectionEjson(gz);
    expect(restored).toHaveLength(1);
    expect(restored[0]._id).toBeInstanceOf(ObjectId);
    expect((restored[0]._id as ObjectId).equals(id1)).toBe(true);
    expect((restored[0].tenantId as ObjectId).equals(id2)).toBe(true);
    expect(restored[0].createdAt).toBeInstanceOf(Date);
    expect((restored[0].createdAt as Date).toISOString()).toBe("2026-12-13T10:00:00.000Z");
    expect(restored[0].priceMin).toBe(2500);
  });

  it("restores an archived product with plan limit check and audit log", async () => {
    const tenantId = new ObjectId();
    const actorUserId = new ObjectId();
    const productId = new ObjectId();

    mockProductsFindOne.mockResolvedValueOnce({
      _id: productId,
      tenantId,
      name: "Kente Tote Bag",
      status: "archived",
    });

    await restoreProduct({ tenantId, actorUserId, productId });

    expect(mockAssertPlanLimit).toHaveBeenCalledWith(tenantId, "products");
    expect(mockProductsUpdateOne).toHaveBeenCalledWith(
      { _id: productId },
      expect.objectContaining({
        $set: expect.objectContaining({ status: "active" }),
      }),
    );
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        category: "commerce",
        action: "product.restored",
        outcome: "success",
      }),
    );
  });

  it("returns 200 ok on healthy DB ping and sanitized 503 degraded when DB fails", async () => {
    mockPingCommand.mockResolvedValueOnce({ ok: 1 });
    const okRes = await healthGet();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    const okBody = await okRes.json();
    expect(okBody.status).toBe("ok");
    expect(okBody.service).toBe("commefy");
    expect(okBody.checks.database.status).toBe("up");

    mockPingCommand.mockRejectedValueOnce(
      new Error("connection mongodb+srv://user:pass@cluster.mongodb.net failed"),
    );
    const failRes = await healthGet();
    expect(failRes.status).toBe(503);
    const failText = await failRes.text();
    const failBody = JSON.parse(failText);
    expect(failBody.status).toBe("degraded");
    expect(failBody.checks.database.status).toBe("down");
    expect(failText).not.toContain("mongodb+srv");
    expect(failText).not.toContain("pass");
  });
});
