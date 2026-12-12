import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { ObjectId } from "mongodb";
import {
  buildAuditFilter,
  formatAuditLogsCsv,
  sanitizeCsvCell,
  serializeAuditLog,
  type SerializedAuditLog,
} from "@/features/audit/format";
import { recordAudit } from "@/lib/audit";
import { resetEnvCache } from "@/lib/env";
import type { AuditLogDoc } from "@/lib/db/types";

const mockInsertOne = vi.fn();

vi.mock("@/lib/db/collections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/collections")>();
  return {
    ...actual,
    platformCollection: vi.fn(async (name: string) => {
      if (name === "auditLogs") {
        return { insertOne: mockInsertOne };
      }
      return actual.platformCollection(name as any);
    }),
  };
});

describe("Audit Trail Core & Export Security Tests", () => {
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

  it("neutralizes spreadsheet CSV formula injection payloads", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-2+3")).toBe("'-2+3");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell("  =HYPERLINK(\"http://evil.test\")")).toBe(
      "\"'  =HYPERLINK(\"\"http://evil.test\"\")\"",
    );
    expect(sanitizeCsvCell("\t=1")).toBe("'\t=1");
    expect(sanitizeCsvCell("\r+1")).toBe("\"\'\r+1\"");
    expect(sanitizeCsvCell("hello, \"world\"")).toBe("\"hello, \"\"world\"\"\"");
    expect(sanitizeCsvCell("user.login")).toBe("user.login");
  });

  it("formats audit logs into CSV with optional tenant columns", () => {
    const sample: SerializedAuditLog[] = [
      {
        id: "66f000000000000000000001",
        tenantId: "66f000000000000000000010",
        tenantName: "Acme, Shop",
        tenantSlug: "acme-shop",
        category: "admin",
        action: "product.updated",
        outcome: "success",
        actor: { type: "user", id: "u1", email: "=evil@example.com" },
        target: { type: "product", id: "p1" },
        metadata: { price: 1500 },
        requestId: "req-123",
        ipHash: "abcd1234",
        createdAt: "2026-01-01T12:00:00.000Z",
      },
    ];

    const tenantCsv = formatAuditLogsCsv(sample, false);
    const tenantLines = tenantCsv.split("\r\n");
    expect(tenantLines[0]).toContain("Timestamp,Category,Action,Outcome");
    expect(tenantLines[0]).not.toContain("Tenant Name");
    expect(tenantLines[1]).toContain("'=evil@example.com");

    const platformCsv = formatAuditLogsCsv(sample, true);
    const platformLines = platformCsv.split("\r\n");
    expect(platformLines[0]).toContain("Timestamp,Tenant Name,Tenant Slug,Category");
    expect(platformLines[1]).toContain("\"Acme, Shop\",acme-shop");
  });

  it("enforces tenantId isolation and escapes regex search in buildAuditFilter", () => {
    const tenantId = new ObjectId();
    const filter = buildAuditFilter({
      tenantId,
      category: "security",
      outcome: "denied",
      search: "(a+)+$.*",
    });

    expect(filter["tenantId"]).toEqual(tenantId);
    expect(filter["category"]).toBe("security");
    expect(filter["outcome"]).toBe("denied");

    const orClauses = filter["$or"] as Array<Record<string, { $regex: string }>>;
    expect(orClauses.length).toBeGreaterThan(0);
    // Regex metacharacters must be escaped
    expect(orClauses[0].action.$regex).toBe("\\(a\\+\\)\\+\\$\\.\\*");

    // Invalid category/outcome values and "all" must be ignored
    const openFilter = buildAuditFilter({
      category: "all",
      outcome: "invalid_status",
    });
    expect(openFilter["category"]).toBeUndefined();
    expect(openFilter["outcome"]).toBeUndefined();
  });

  it("serializes AuditLogDoc to plain JSON-safe objects", () => {
    const docId = new ObjectId();
    const tenantId = new ObjectId();
    const refId = new ObjectId();
    const createdAt = new Date("2026-06-15T10:20:30.000Z");

    const doc: AuditLogDoc = {
      _id: docId,
      tenantId,
      category: "commerce",
      action: "order.created",
      outcome: "success",
      actor: { type: "customer", id: "cust-1", email: "buyer@example.com" },
      target: { type: "order", id: refId.toHexString() },
      metadata: { nestedId: refId, paidAt: createdAt },
      requestId: "req-xyz",
      ipHash: "hash123",
      createdAt,
    };

    const lookup = new Map([[tenantId.toHexString(), { name: "Kofi Goods", slug: "kofi-goods" }]]);
    const serialized = serializeAuditLog(doc, lookup);

    expect(serialized.id).toBe(docId.toHexString());
    expect(serialized.tenantId).toBe(tenantId.toHexString());
    expect(serialized.tenantName).toBe("Kofi Goods");
    expect(serialized.tenantSlug).toBe("kofi-goods");
    expect(serialized.createdAt).toBe("2026-06-15T10:20:30.000Z");
    expect(serialized.metadata?.nestedId).toBe(refId.toHexString());
    expect(serialized.metadata?.paidAt).toBe("2026-06-15T10:20:30.000Z");
  });

  it("redacts sensitive metadata keys and hashes client IP in recordAudit", async () => {
    mockInsertOne.mockResolvedValue({ acknowledged: true });
    const tenantId = new ObjectId();

    await recordAudit({
      tenantId,
      category: "security",
      action: "user.login",
      outcome: "success",
      actor: { type: "user", id: "user-1", email: "Merchant@Example.com" },
      metadata: {
        password: "SuperSecretPassword123!",
        secretKey: "sk_live_secret",
        safeField: "visible",
      },
      requestId: "req-abc",
      ip: "203.0.113.42",
    });

    expect(mockInsertOne).toHaveBeenCalledTimes(1);
    const saved = mockInsertOne.mock.calls[0][0] as AuditLogDoc;

    expect(saved.tenantId).toEqual(tenantId);
    expect(saved.actor.email).toBe("merchant@example.com");
    expect(saved.requestId).toBe("req-abc");
    expect(saved.ipHash).toBeDefined();
    expect(saved.ipHash).not.toContain("203.0.113.42");
    expect(saved.metadata?.password).toBe("[redacted]");
    expect(saved.metadata?.secretKey).toBe("[redacted]");
    expect(saved.metadata?.safeField).toBe("visible");
  });
});
