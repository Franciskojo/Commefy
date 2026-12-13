import { redirect } from "next/navigation";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { getMfaStatus } from "@/features/auth/mfa";
import { AdminForbiddenCard } from "@/components/admin/AdminForbiddenCard";
import { MfaSecurityPanel } from "@/components/security/MfaSecurityPanel";

export default async function TenantSecurityMfaPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return null;

  let staff;
  try {
    staff = await requireTenantStaff(tenant._id, "store:read");
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === "UNAUTHENTICATED") {
      redirect(`/auth/login?redirect=/admin/${tenantSlug}/security`);
    }
    if (code === "MFA_REQUIRED") {
      redirect("/auth/mfa");
    }
    return <AdminForbiddenCard tenantSlug={tenantSlug} sectionName="Security & MFA" />;
  }

  const status = await getMfaStatus(staff.user._id);

  return (
    <MfaSecurityPanel
      initialStatus={status}
      revalidatePathValue={`/admin/${tenantSlug}/security`}
    />
  );
}
