import "server-only";
import { ObjectId } from "mongodb";
import { platformCollection } from "@/lib/db/collections";
import {
  buildAuditFilter,
  serializeAuditLog,
  type AuditFilterParams,
  type SerializedAuditLog,
} from "./format";

export interface QueryAuditLogsParams extends AuditFilterParams {
  page?: number;
  limit?: number;
  includeTenantMeta?: boolean;
}

export interface AuditStats {
  total: number;
  success: number;
  failure: number;
  denied: number;
}

export interface QueryAuditLogsResult {
  logs: SerializedAuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: AuditStats;
}

async function resolveTenantLookup(
  tenantIds: ObjectId[],
): Promise<Map<string, { name: string; slug: string }>> {
  const map = new Map<string, { name: string; slug: string }>();
  if (tenantIds.length === 0) return map;

  const uniqueMap = new Map<string, ObjectId>();
  for (const id of tenantIds) {
    uniqueMap.set(id.toHexString(), id);
  }

  const tenantsCol = await platformCollection("tenants");
  const docs = await tenantsCol
    .find(
      { _id: { $in: Array.from(uniqueMap.values()) } },
      { projection: { _id: 1, name: 1, slug: 1 } },
    )
    .toArray();

  for (const t of docs) {
    map.set(t._id.toHexString(), { name: t.name, slug: t.slug });
  }
  return map;
}

export async function queryAuditLogs(
  params: QueryAuditLogsParams,
): Promise<QueryAuditLogsResult> {
  const col = await platformCollection("auditLogs");

  const filter = buildAuditFilter(params);
  // Base filter keeps tenantId + category + date + search scope, while varying outcome for KPI cards
  const statsBaseFilter = buildAuditFilter({
    tenantId: params.tenantId,
    category: params.category,
    search: params.search,
    from: params.from,
    to: params.to,
  });

  const limit = Math.min(100, Math.max(1, params.limit || 50));
  const requestedPage = Math.max(1, params.page || 1);

  const [total, successCount, failureCount, deniedCount] = await Promise.all([
    col.countDocuments(filter),
    col.countDocuments({ ...statsBaseFilter, outcome: "success" }),
    col.countDocuments({ ...statsBaseFilter, outcome: "failure" }),
    col.countDocuments({ ...statsBaseFilter, outcome: "denied" }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, totalPages);
  const skip = (page - 1) * limit;

  const docs = await col
    .find(filter, { sort: { createdAt: -1 }, skip, limit })
    .toArray();

  const tenantLookup = params.includeTenantMeta
    ? await resolveTenantLookup(
        docs.map((d) => d.tenantId).filter((id): id is ObjectId => Boolean(id)),
      )
    : undefined;

  return {
    logs: docs.map((d) => serializeAuditLog(d, tenantLookup)),
    total,
    page,
    limit,
    totalPages,
    stats: {
      total: successCount + failureCount + deniedCount,
      success: successCount,
      failure: failureCount,
      denied: deniedCount,
    },
  };
}

export interface ExportAuditLogsParams extends AuditFilterParams {
  includeTenantMeta?: boolean;
  maxRows?: number;
}

export async function exportAuditLogs(
  params: ExportAuditLogsParams,
): Promise<SerializedAuditLog[]> {
  const col = await platformCollection("auditLogs");
  const filter = buildAuditFilter(params);
  const maxRows = Math.min(2000, Math.max(1, params.maxRows || 1000));

  const docs = await col
    .find(filter, { sort: { createdAt: -1 }, limit: maxRows })
    .toArray();

  const tenantLookup = params.includeTenantMeta
    ? await resolveTenantLookup(
        docs.map((d) => d.tenantId).filter((id): id is ObjectId => Boolean(id)),
      )
    : undefined;

  return docs.map((d) => serializeAuditLog(d, tenantLookup));
}
