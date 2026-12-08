import React from "react";
import { NewProductForm } from "./NewProductForm";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default async function NewProductPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Link
          href={`/admin/${tenantSlug}/products`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to products
        </Link>
        <h1 className="text-3xl font-extrabold text-slate-900 mt-2 tracking-tight">Create Product</h1>
      </div>

      <NewProductForm tenantSlug={tenantSlug} />
    </div>
  );
}
