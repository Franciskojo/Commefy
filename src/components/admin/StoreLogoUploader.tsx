"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ImageUploader, type UploadedImage } from "@/components/admin/ImageUploader";
import { saveStoreLogoAction } from "@/app/admin/[tenantSlug]/settings/actions";
import { swal } from "@/components/ui/sweet-alert";
import { CheckCircle2, Loader2 } from "lucide-react";

interface StoreLogoUploaderProps {
  tenantSlug: string;
  storeName: string;
  initialLogoUrl?: string;
}

export function StoreLogoUploader({
  tenantSlug,
  storeName,
  initialLogoUrl = "",
}: StoreLogoUploaderProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const initialImages: UploadedImage[] = initialLogoUrl
    ? [{ url: initialLogoUrl, mediaId: "", alt: `${storeName} logo` }]
    : [];

  const handleChange = useCallback(
    async (imgs: UploadedImage[]) => {
      const first = imgs[0];
      // Wait until optimistic upload finishes (when previewUrl is set and url is still empty)
      if (first && !first.url && first.previewUrl) {
        return;
      }

      setSaving(true);
      setSavedNotice(null);

      try {
        const res = await saveStoreLogoAction({
          tenantSlug,
          url: first?.url || "",
          mediaId: first?.mediaId || undefined,
        });

        if (res.error) {
          await swal.error("Could Not Save Logo", res.error);
          return;
        }

        setSavedNotice(
          first
            ? "Saved to storefront & dashboard"
            : "Logo removed from storefront & dashboard",
        );
        router.refresh();
      } catch (err) {
        await swal.error(
          "Could Not Save Logo",
          err instanceof Error ? err.message : "Failed to save store logo.",
        );
      } finally {
        setSaving(false);
      }
    },
    [router, tenantSlug],
  );

  return (
    <div className="space-y-2">
      <input type="hidden" name="logoSectionPresent" value="1" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-medium text-slate-700">Store Logo</label>
        {saving && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving logo...
          </span>
        )}
        {!saving && savedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
            <CheckCircle2 className="w-3.5 h-3.5" /> {savedNotice}
          </span>
        )}
      </div>

      <ImageUploader
        tenantSlug={tenantSlug}
        fieldName="logoImage"
        maxImages={1}
        itemLabel="store logo"
        badgeLabel="Logo"
        previewFit="contain"
        initialImages={initialImages}
        onChange={handleChange}
      />

      <p className="text-xs text-slate-500">
        Upload your brand logo (PNG, WebP, JPEG, or GIF). Changes save automatically to your storefront header, footer, and dashboard sidebar.
      </p>
    </div>
  );
}
