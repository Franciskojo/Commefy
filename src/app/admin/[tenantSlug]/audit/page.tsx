import { redirect } from "next/navigation";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { queryAuditLogs } from "@/features/audit/service";
import { TENANT_AUDIT_CATEGORIES } from "@/features/audit/format";
import { AdminForbiddenCard } from "@/components/admin/AdminForbiddenCard";
import { AuditTrailView } from "@/components/audit/AuditTrailView";

export default async function TenantAuditTrailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{
    category?: string;
    outcome?: string;
    search?: string;
    page?: string;
  }>;
}) {
  const { tenantSlug } = await params;
  const { category, outcome, search, page } = await searchParams;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return null;

  try {
    await requireTenantStaff(tenant._id, "audit:read");
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "UNAUTHENTICATED"
    ) {
      redirect(`/auth/login?redirect=/admin/${tenantSlug}/audit`);
    }
    return <AdminForbiddenCard tenantSlug={tenantSlug} sectionName="Audit Trail" />;
  }

  const parsedPage = Math.max(1, Number.parseInt(page || "1", 10) || 1);
  const result = await queryAuditLogs({
    tenantId: tenant._id,
    category,
    outcome,
    search,
    page: parsedPage,
    limit: 30,
  });

  const activeCategory = category && category.trim() ? category.toLowerCase() : "all";
  const activeOutcome = outcome && outcome.trim() ? outcome.toLowerCase() : "all";

  return (
    <AuditTrailView
      title="Store Audit Trail"
      subtitle={`Tamper-evident record of administrative, commerce, billing, and security events for ${tenant.name}.`}
      basePath={`/admin/${tenantSlug}/audit`}
      exportBasePath={`/api/admin/${tenantSlug}/audit/export`}
      categories={["all", ...TENANT_AUDIT_CATEGORIES]}
      logs={result.logs}
      total={result.total}
      page={result.page}
      totalPages={result.totalPages}
      stats={result.stats}
      activeCategory={activeCategory}
      activeOutcome={activeOutcome}
      activeSearch={search || ""}
    />
  );
}
