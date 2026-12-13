import React from "react";
import { platformCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { formatMoney } from "@/lib/money";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProductShareActions } from "@/components/admin/ProductShareActions";
import { SweetForm } from "@/components/ui/sweet-form";
import { restoreProductAction } from "./[productId]/actions";
import Link from "next/link";
import { Plus, Package, ShoppingBag, Pencil, ExternalLink, RotateCcw } from "lucide-react";

export default async function TenantAdminProductsPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return null;

  const db = await tenantDb(tenant._id);
  const settings = await db.storeSettings.findOne({});
  const currency = settings?.currency || "USD";
  const storeName = settings?.storeName || tenant.name;

  const [products, inventoryDocs] = await Promise.all([
    db.products.find({}, { sort: { createdAt: -1 } }).toArray(),
    db.inventory.find({}).toArray(),
  ]);

  const stockByProduct = new Map<string, number>();
  for (const inv of inventoryDocs) {
    const pid = inv.productId.toHexString();
    const avail = Math.max(0, inv.onHand - inv.reserved);
    stockByProduct.set(pid, (stockByProduct.get(pid) || 0) + avail);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Products</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage your catalog, edit pricing &amp; stock, and share instant WhatsApp product links.
          </p>
        </div>

        <Link href={`/admin/${tenantSlug}/products/new`}>
          <Button className="shadow-md">
            <Plus className="w-4 h-4 mr-1.5" /> Add New Product
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="p-0">
          {products.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-3">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-lg font-bold text-slate-800">No products added yet</h3>
              <p className="text-sm max-w-sm mx-auto">
                Get started by adding your first product to begin selling online and on WhatsApp.
              </p>
              <Link href={`/admin/${tenantSlug}/products/new`} className="inline-block mt-2">
                <Button size="sm">Create First Product</Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase font-semibold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Product</th>
                    <th className="px-6 py-3">SKU</th>
                    <th className="px-6 py-3">Stock</th>
                    <th className="px-6 py-3">Price</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Social Share</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((product) => {
                    const firstVariant = product.variants[0];
                    const stock = stockByProduct.get(product._id.toHexString()) ?? 0;
                    const formattedPrice = formatMoney(product.priceMin, currency);
                    const productPath = `/store/${tenantSlug}/products/${product.slug}`;

                    return (
                      <tr key={product._id.toHexString()} className="hover:bg-slate-50/60">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-lg bg-slate-100 shrink-0 overflow-hidden flex items-center justify-center">
                              {product.images?.[0]?.url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={product.images[0].url}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ShoppingBag className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`/admin/${tenantSlug}/products/${product._id.toHexString()}`}
                                className="font-bold text-slate-900 hover:text-indigo-600 truncate block"
                              >
                                {product.name}
                              </Link>
                              {product.brand && (
                                <p className="text-xs text-indigo-600 font-semibold">{product.brand}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-xs font-mono text-slate-600">
                          {firstVariant?.sku || "—"}
                        </td>
                        <td className="px-6 py-4 text-xs font-semibold">
                          <span className={stock > 0 ? "text-emerald-700" : "text-rose-600"}>
                            {stock} avail
                          </span>
                        </td>
                        <td className="px-6 py-4 font-black text-slate-900">
                          {formattedPrice}
                        </td>
                        <td className="px-6 py-4">
                          <Badge
                            variant={
                              product.status === "active"
                                ? "success"
                                : product.status === "archived"
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {product.status}
                          </Badge>
                        </td>
                        <td className="px-6 py-4">
                          <ProductShareActions
                            productPath={productPath}
                            productName={product.name}
                            formattedPrice={formattedPrice}
                            storeName={storeName}
                          />
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {product.status === "archived" && (
                              <SweetForm
                                action={restoreProductAction}
                                confirmTitle="Restore Product?"
                                confirmText={`"${product.name}" will become active and visible on your storefront again.`}
                                confirmButtonText="Restore Product"
                                successTitle="Product Restored!"
                                errorTitle="Could Not Restore Product"
                              >
                                <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                <input
                                  type="hidden"
                                  name="productId"
                                  value={product._id.toHexString()}
                                />
                                <button
                                  type="submit"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                                </button>
                              </SweetForm>
                            )}
                            <Link
                              href={`/admin/${tenantSlug}/products/${product._id.toHexString()}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </Link>
                            <Link
                              href={productPath}
                              target="_blank"
                              title="View on Storefront"
                              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
