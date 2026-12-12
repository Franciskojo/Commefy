import { NextRequest, NextResponse } from "next/server";
import { requirePlatformStaff } from "@/lib/auth/context";
import { exportAuditLogs } from "@/features/audit/service";
import { formatAuditLogsCsv } from "@/features/audit/format";
import { guardRequest } from "@/lib/security/api-guard";
import { toPublicError } from "@/lib/errors";
import { recordAudit } from "@/lib/audit";

export async function GET(req: NextRequest) {
  try {
    await guardRequest(req, "platform-audit-export", 20, 60);

    const actor = await requirePlatformStaff("platform:audit_read");

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format")?.toLowerCase() === "json" ? "json" : "csv";
    const category = searchParams.get("category") || undefined;
    const outcome = searchParams.get("outcome") || undefined;
    const search = searchParams.get("search") || undefined;

    const logs = await exportAuditLogs({
      category,
      outcome,
      search,
      includeTenantMeta: true,
    });

    await recordAudit({
      category: "platform",
      action: "audit.exported",
      outcome: "success",
      actor: {
        type: "user",
        id: actor.user._id.toHexString(),
        email: actor.user.email,
      },
      metadata: {
        scope: "platform",
        format,
        count: logs.length,
        category: category || "all",
        outcome: outcome || "all",
      },
    });

    const dateStamp = new Date().toISOString().slice(0, 10);

    if (format === "json") {
      return new NextResponse(
        JSON.stringify({ exportedAt: new Date().toISOString(), count: logs.length, logs }, null, 2),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="commefy-platform-audit-${dateStamp}.json"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }

    const csv = formatAuditLogsCsv(logs, true);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="commefy-platform-audit-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const pub = toPublicError(err);
    return NextResponse.json({ error: pub.body }, { status: pub.status });
  }
}
