import type { ObjectId } from "mongodb";
import type { AuditCategory, AuditLogDoc } from "@/lib/db/types";
import { escapeRegex } from "@/lib/security/sanitize";

export const AUDIT_CATEGORIES: readonly AuditCategory[] = [
  "security",
  "admin",
  "commerce",
  "platform",
  "billing",
];

export const TENANT_AUDIT_CATEGORIES: readonly AuditCategory[] = [
  "admin",
  "commerce",
  "security",
  "billing",
];

export const AUDIT_OUTCOMES = ["success", "failure", "denied"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export interface SerializedAuditLog {
  id: string;
  tenantId?: string;
  tenantName?: string;
  tenantSlug?: string;
  category: AuditCategory;
  action: string;
  outcome: AuditOutcome;
  actor: {
    type: "user" | "customer" | "system" | "anonymous";
    id?: string;
    email?: string;
  };
  target?: {
    type: string;
    id?: string;
  };
  metadata?: Record<string, unknown>;
  requestId?: string;
  ipHash?: string;
  createdAt: string;
}

export interface AuditFilterParams {
  tenantId?: ObjectId;
  category?: string;
  outcome?: string;
  search?: string;
  from?: Date;
  to?: Date;
}

/**
 * Builds a MongoDB filter for querying auditLogs.
 * Strictly scopes by `tenantId` whenever supplied to guarantee multi-tenant isolation.
 */
export function buildAuditFilter(params: AuditFilterParams): Record<string, unknown> {
  const filter: Record<string, unknown> = {};

  if (params.tenantId) {
    filter["tenantId"] = params.tenantId;
  }

  const normalizedCategory = params.category?.trim().toLowerCase();
  if (
    normalizedCategory &&
    normalizedCategory !== "all" &&
    (AUDIT_CATEGORIES as readonly string[]).includes(normalizedCategory)
  ) {
    filter["category"] = normalizedCategory;
  }

  const normalizedOutcome = params.outcome?.trim().toLowerCase();
  if (
    normalizedOutcome &&
    normalizedOutcome !== "all" &&
    (AUDIT_OUTCOMES as readonly string[]).includes(normalizedOutcome)
  ) {
    filter["outcome"] = normalizedOutcome;
  }

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    const safeSearch = escapeRegex(trimmedSearch.slice(0, 100));
    filter["$or"] = [
      { action: { $regex: safeSearch, $options: "i" } },
      { "actor.email": { $regex: safeSearch, $options: "i" } },
      { "actor.id": { $regex: safeSearch, $options: "i" } },
      { "target.type": { $regex: safeSearch, $options: "i" } },
      { "target.id": { $regex: safeSearch, $options: "i" } },
      { requestId: { $regex: safeSearch, $options: "i" } },
    ];
  }

  const createdRange: Record<string, Date> = {};
  if (params.from instanceof Date && !Number.isNaN(params.from.getTime())) {
    createdRange["$gte"] = params.from;
  }
  if (params.to instanceof Date && !Number.isNaN(params.to.getTime())) {
    createdRange["$lte"] = params.to;
  }
  if (Object.keys(createdRange).length > 0) {
    filter["createdAt"] = createdRange;
  }

  return filter;
}

/**
 * Recursively converts Mongo/BSON values in metadata to plain JSON-safe values
 * so AuditLog objects can safely cross Server -> Client Component boundaries.
 */
function toPlainJsonValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(toPlainJsonValue);
  if (typeof val === "object") {
    if (
      "toHexString" in val &&
      typeof (val as { toHexString?: unknown }).toHexString === "function"
    ) {
      return (val as { toHexString: () => string }).toHexString();
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = toPlainJsonValue(v);
      }
    }
    return out;
  }
  return val;
}

export function serializeAuditLog(
  doc: AuditLogDoc,
  tenantLookup?: Map<string, { name: string; slug: string }>,
): SerializedAuditLog {
  const tenantIdStr = doc.tenantId ? doc.tenantId.toHexString() : undefined;
  const tenantMeta = tenantIdStr ? tenantLookup?.get(tenantIdStr) : undefined;

  return {
    id: doc._id.toHexString(),
    tenantId: tenantIdStr,
    tenantName: tenantMeta?.name,
    tenantSlug: tenantMeta?.slug,
    category: doc.category,
    action: doc.action,
    outcome: doc.outcome,
    actor: {
      type: doc.actor?.type || "system",
      id: doc.actor?.id,
      email: doc.actor?.email,
    },
    target: doc.target
      ? {
          type: doc.target.type,
          id: doc.target.id,
        }
      : undefined,
    metadata: doc.metadata
      ? (toPlainJsonValue(doc.metadata) as Record<string, unknown>)
      : undefined,
    requestId: doc.requestId,
    ipHash: doc.ipHash,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : new Date(doc.createdAt).toISOString(),
  };
}

/**
 * Neutralizes spreadsheet/CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * and applies RFC-4180 CSV quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";

  let raw =
    typeof value === "string"
      ? value
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);

  // Guard against Excel / Google Sheets formula injection even with leading spaces
  if (/^[\s]*[=+\-@\t\r]/.test(raw) || /^[\t\r]/.test(raw)) {
    raw = `'${raw}`;
  }

  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }

  return raw;
}

export function formatAuditLogsCsv(
  logs: SerializedAuditLog[],
  includeTenant = false,
): string {
  const headers = [
    "Timestamp",
    ...(includeTenant ? ["Tenant Name", "Tenant Slug"] : []),
    "Category",
    "Action",
    "Outcome",
    "Actor Type",
    "Actor Email",
    "Actor ID",
    "Target Type",
    "Target ID",
    "Request ID",
    "IP Hash",
    "Metadata",
  ];

  const rows = logs.map((log) => {
    const cols: unknown[] = [
      log.createdAt,
      ...(includeTenant ? [log.tenantName ?? "", log.tenantSlug ?? ""] : []),
      log.category,
      log.action,
      log.outcome,
      log.actor.type,
      log.actor.email ?? "",
      log.actor.id ?? "",
      log.target?.type ?? "",
      log.target?.id ?? "",
      log.requestId ?? "",
      log.ipHash ?? "",
      log.metadata ? JSON.stringify(log.metadata) : "",
    ];
    return cols.map(sanitizeCsvCell).join(",");
  });

  return [headers.map(sanitizeCsvCell).join(","), ...rows].join("\r\n");
}
