import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { platformCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { getProductById } from "@/features/products/service";
import { getStorePublicUrl } from "@/lib/tenant/urls.server";
import { parseObjectId } from "@/lib/ids";
import { CURRENCIES } from "@/lib/money";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { EditProductForm } from "./EditProductForm";

function minorToDecimalString(minor: number, currency: string): string {
  const exponent = CURRENCIES[currency as keyof typeof CURRENCIES]?.exponent ?? 2;
  return (minor / Math.pow(10, exponent)).toFixed(exponent);
}

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; productId: string }>;
}) {
  const { tenantSlug, productId } = await params;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) notFound();

  let productObjectId;
  try {
    productObjectId = parseObjectId(productId);
  } catch {
    notFound();
  }

  const product = await getProductById(tenant._id, productObjectId);
  if (!product) notFound();

  const db = await tenantDb(tenant._id);
  const settings = await db.storeSettings.findOne({});
  const currency = settings?.currency || "USD";

  const primaryVariant = product.variants[0];
  const inv = primaryVariant
    ? await db.inventory.findOne({ variantId: primaryVariant._id })
    : null;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            href={`/admin/${tenantSlug}/products`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to products
          </Link>
          <h1 className="text-3xl font-extrabold text-slate-900 mt-2 tracking-tight">
            Edit Product
          </h1>
        </div>

        <a
          href={getStorePublicUrl(tenantSlug, `/products/${product.slug}`)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-700"
        >
          View Live Product <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <EditProductForm
        tenantSlug={tenantSlug}
        currency={currency}
        product={{
          id: product._id.toHexString(),
          name: product.name,
          slug: product.slug,
          description: product.description,
          brand: product.brand || "",
          status: product.status,
          featured: product.featured,
          sku: primaryVariant?.sku || "PROD-001",
          priceMajor: minorToDecimalString(primaryVariant?.price || 0, currency),
          salePriceMajor:
            primaryVariant?.salePrice !== undefined
              ? minorToDecimalString(primaryVariant.salePrice, currency)
              : "",
          stockOnHand: inv?.onHand ?? 0,
          images: product.images.map((img) => ({
            url: img.url,
            mediaId: img.mediaId?.toHexString() || "",
            alt: img.alt || product.name,
          })),
        }}
      />
    </div>
  );
}
