import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { ForgotPasswordClient } from "./ForgotPasswordClient";

export default async function CustomerForgotPasswordPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await resolveStorefrontTenant(slug);
  const db = await tenantDb(tenant._id);
  const settings = await db.storeSettings.findOne({});

  const primaryColor = settings?.branding?.primaryColor || "#4f46e5";
  const storeName = settings?.storeName || tenant.name;

  return (
    <div className="max-w-md mx-auto py-12 px-4 sm:px-6">
      <ForgotPasswordClient slug={slug} storeName={storeName} primaryColor={primaryColor} />
    </div>
  );
}
