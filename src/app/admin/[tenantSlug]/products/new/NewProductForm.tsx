"use client";

import React from "react";
import { createProductAction } from "./actions";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { ImageUploader } from "@/components/admin/ImageUploader";
import { swal, isNextRedirectError } from "@/components/ui/sweet-alert";

interface Props {
  tenantSlug: string;
}

export function NewProductForm({ tenantSlug }: Props) {
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);

    const formData = new FormData(e.currentTarget);
    try {
      const result = await createProductAction(formData);
      if (result?.error) {
        setError(result.error);
        setPending(false);
        await swal.error("Could Not Publish Product", result.error);
        return;
      }
      swal.success("Product Published!", "Your product is now live in your store catalog.");
    } catch (err) {
      if (isNextRedirectError(err)) {
        swal.success("Product Published!", "Your product is now live in your store catalog.");
        throw err;
      }
      const msg = "Something went wrong. Please try again.";
      setError(msg);
      setPending(false);
      await swal.error("Publish Failed", msg);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <input type="hidden" name="tenantSlug" value={tenantSlug} />

      <Card className="space-y-6">
        <CardHeader>
          <CardTitle>General Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Input
            label="Product Title *"
            name="name"
            required
            placeholder="e.g. Wireless Ergonomic Keyboard"
          />
          <Input
            label="Brand / Manufacturer"
            name="brand"
            placeholder="e.g. Acme Tech"
          />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Description *</label>
            <textarea
              name="description"
              required
              rows={4}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
              placeholder="Detailed description of features, materials, and specs..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Product Images
            </label>
            <ImageUploader tenantSlug={tenantSlug} fieldName="images" maxImages={5} />
          </div>
        </CardContent>

        <CardHeader className="pt-0">
          <CardTitle>Pricing &amp; Inventory</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Base Price ($) *"
              name="price"
              required
              type="number"
              step="0.01"
              min="0.01"
              placeholder="29.99"
            />
            <Input
              label="Sale Price ($ - Optional)"
              name="salePrice"
              type="number"
              step="0.01"
              placeholder="24.99"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="SKU Identifier *"
              name="sku"
              required
              placeholder="PROD-001"
            />
            <Input
              label="Initial Stock Units *"
              name="initialStock"
              type="number"
              defaultValue="20"
              min="0"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="pt-4 flex justify-end gap-3">
            <Link href={`/admin/${tenantSlug}/products`}>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>
            <Button type="submit" disabled={pending}>
              <Plus className="w-4 h-4 mr-1.5" />
              {pending ? "Publishing…" : "Publish Product"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
