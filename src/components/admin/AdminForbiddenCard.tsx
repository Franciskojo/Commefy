import React from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export function AdminForbiddenCard({
  tenantSlug,
  sectionName,
}: {
  tenantSlug: string;
  sectionName: string;
}) {
  return (
    <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl shadow-sm p-8 text-center border border-slate-200">
      <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
        <ShieldAlert className="w-7 h-7" />
      </div>
      <h2 className="text-xl font-bold text-slate-900 mb-2">Restricted Section</h2>
      <p className="text-sm text-slate-600 mb-6">
        Your staff role does not have permission to access <strong>{sectionName}</strong>. Please contact your store owner if you need access.
      </p>
      <Link
        href={`/admin/${tenantSlug}`}
        className="inline-block px-5 py-2.5 rounded-lg bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 transition-colors"
      >
        Back to Overview
      </Link>
    </div>
  );
}
