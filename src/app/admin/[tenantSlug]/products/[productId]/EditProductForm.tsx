"use client";

import React from "react";
import Link from "next/link";
import { updateProductAction, archiveProductAction } from "./actions";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ImageUploader, type UploadedImage } from "@/components/admin/ImageUploader";
import { Save, Archive } from "lucide-react";
import { swal, isNextRedirectError } from "@/components/ui/sweet-alert";
import { SweetForm } from "@/components/ui/sweet-form";

interface EditProductFormProps {
  tenantSlug: string;
  currency: string;
  product: {
    id: string;
    name: string;
    slug: string;
    description: string;
    brand: string;
    status: "draft" | "active" | "archived";
    featured: boolean;
    sku: string;
    priceMajor: string;
    salePriceMajor: string;
    stockOnHand: number;
    images: UploadedImage[];
  };
}

export function EditProductForm({ tenantSlug, currency, product }: EditProductFormProps) {
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);

    const formData = new FormData(e.currentTarget);
    try {
      const res = await updateProductAction(formData);
      if (res?.error) {
        setError(res.error);
        setPending(false);
        await swal.error("Update Failed", res.error);
        return;
      }
      swal.success("Product Updated!", "Your product details and stock have been saved.");
    } catch (err) {
      if (isNextRedirectError(err)) {
        swal.success("Product Updated!", "Your product details and stock have been saved.");
        throw err;
      }
      const msg = "Could not update product. Please try again.";
      setError(msg);
      setPending(false);
      await swal.error("Update Failed", msg);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit}>
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="productId" value={product.id} />

        <Card className="space-y-6">
          <CardHeader>
            <CardTitle>General Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label="Product Title *"
              name="name"
              required
              defaultValue={product.name}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Brand / Manufacturer"
                name="brand"
                defaultValue={product.brand}
                placeholder="e.g. Acme Tech"
              />
              <Input
                label="URL Slug"
                name="slug"
                defaultValue={product.slug}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Visibility Status
                </label>
                <select
                  name="status"
                  defaultValue={product.status}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="active">Active (Visible on Storefront)</option>
                  <option value="draft">Draft (Hidden)</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    name="featured"
                    defaultChecked={product.featured}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Feature on Storefront Homepage</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Description *
              </label>
              <textarea
                name="description"
                required
                rows={4}
                defaultValue={product.description}
                className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Product Images
              </label>
              <ImageUploader
                tenantSlug={tenantSlug}
                fieldName="images"
                maxImages={5}
                initialImages={product.images}
              />
            </div>
          </CardContent>

          <CardHeader className="pt-0">
            <CardTitle>Pricing &amp; Inventory ({currency})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={`Base Price (${currency}) *`}
                name="price"
                required
                type="number"
                step="0.01"
                min="0.01"
                defaultValue={product.priceMajor}
              />
              <Input
                label={`Sale Price (${currency} - Optional)`}
                name="salePrice"
                type="number"
                step="0.01"
                defaultValue={product.salePriceMajor}
                placeholder="Leave blank to remove discount"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="SKU Identifier *"
                name="sku"
                required
                defaultValue={product.sku}
              />
              <Input
                label="Available Stock On Hand *"
                name="stockOnHand"
                type="number"
                min="0"
                defaultValue={String(product.stockOnHand)}
              />
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="pt-4 flex flex-wrap justify-end gap-3">
              <Link href={`/admin/${tenantSlug}/products`}>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" disabled={pending}>
                <Save className="w-4 h-4 mr-1.5" />
                {pending ? "Saving Changes..." : "Save Changes"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {product.status !== "archived" && (
        <Card className="border-rose-200 bg-rose-50/40">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Archive Product</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Hides this item from your public storefront while preserving historical order records.
              </p>
            </div>
            <SweetForm
              action={archiveProductAction}
              confirmTitle="Archive Product?"
              confirmText="This item will be hidden from your public storefront while preserving historical order records."
              confirmButtonText="Yes, Archive"
              successTitle="Product Archived!"
              successText="The product has been hidden from your storefront."
            >
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="productId" value={product.id} />
              <Button
                type="submit"
                variant="outline"
                className="border-rose-300 text-rose-700 hover:bg-rose-100 text-xs"
              >
                <Archive className="w-3.5 h-3.5 mr-1.5" /> Archive Product
              </Button>
            </SweetForm>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
