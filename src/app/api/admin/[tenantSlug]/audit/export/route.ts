import { NextRequest, NextResponse } from "next/server";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { exportAuditLogs } from "@/features/audit/service";
import { formatAuditLogsCsv } from "@/features/audit/format";
import { guardRequest } from "@/lib/security/api-guard";
import { Errors, toPublicError } from "@/lib/errors";
import { recordAudit } from "@/lib/audit";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    await guardRequest(req, "tenant-audit-export", 20, 60);

    const { tenantSlug } = await params;
    const tenantsCol = await platformCollection("tenants");
    const tenant = await tenantsCol.findOne({ slug: tenantSlug.toLowerCase() });
    if (!tenant) throw Errors.notFound("Store not found");

    const staff = await requireTenantStaff(tenant._id, "audit:read");

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format")?.toLowerCase() === "json" ? "json" : "csv";
    const category = searchParams.get("category") || undefined;
    const outcome = searchParams.get("outcome") || undefined;
    const search = searchParams.get("search") || undefined;

    const logs = await exportAuditLogs({
      tenantId: tenant._id,
      category,
      outcome,
      search,
    });

    await recordAudit({
      tenantId: tenant._id,
      category: "security",
      action: "audit.exported",
      outcome: "success",
      actor: {
        type: "user",
        id: staff.user._id.toHexString(),
        email: staff.user.email,
      },
      metadata: {
        format,
        count: logs.length,
        category: category || "all",
        outcome: outcome || "all",
      },
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeSlug = tenant.slug.replace(/[^a-z0-9-_]/gi, "-");

    if (format === "json") {
      return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), count: logs.length, logs }, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="commefy-${safeSlug}-audit-${dateStamp}.json"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const csv = formatAuditLogsCsv(logs, false);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="commefy-${safeSlug}-audit-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const pub = toPublicError(err);
    return NextResponse.json({ error: pub.body }, { status: pub.status });
  }
}
