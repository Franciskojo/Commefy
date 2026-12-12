import { requirePlatformStaff } from "@/lib/auth/context";
import { queryAuditLogs } from "@/features/audit/service";
import { AUDIT_CATEGORIES } from "@/features/audit/format";
import { AuditTrailView } from "@/components/audit/AuditTrailView";

export default async function PlatformAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    outcome?: string;
    search?: string;
    page?: string;
  }>;
}) {
  await requirePlatformStaff("platform:audit_read");
  const { category, outcome, search, page } = await searchParams;

  const parsedPage = Math.max(1, Number.parseInt(page || "1", 10) || 1);
  const result = await queryAuditLogs({
    category,
    outcome,
    search,
    page: parsedPage,
    limit: 50,
    includeTenantMeta: true,
  });

  const activeCategory = category && category.trim() ? category.toLowerCase() : "all";
  const activeOutcome = outcome && outcome.trim() ? outcome.toLowerCase() : "all";

  return (
    <AuditTrailView
      title="Security & Audit Logs"
      subtitle="Immutable, tamper-evident record of all critical authentication, tenancy, authorization, and administrative events."
      basePath="/platform/audit"
      exportBasePath="/api/platform/audit/export"
      categories={["all", ...AUDIT_CATEGORIES]}
      logs={result.logs}
      total={result.total}
      page={result.page}
      totalPages={result.totalPages}
      stats={result.stats}
      activeCategory={activeCategory}
      activeOutcome={activeOutcome}
      activeSearch={search || ""}
      showTenantColumn
    />
  );
}
