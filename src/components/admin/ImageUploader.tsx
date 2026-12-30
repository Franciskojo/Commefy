"use client";

import React, { useRef, useState, useCallback, useEffect } from "react";
import { X, UploadCloud, Loader2, ImageIcon } from "lucide-react";
import { swal } from "@/components/ui/sweet-alert";

export interface UploadedImage {
  url: string;
  mediaId: string;
  alt: string;
  /** local blob URL for preview before the server confirms */
  previewUrl?: string;
}

interface ImageUploaderProps {
  tenantSlug: string;
  /** Name prefix used for the hidden inputs; defaults to "images" */
  fieldName?: string;
  maxImages?: number;
  initialImages?: UploadedImage[];
  /** Human-readable label for upload messages; defaults to "product image" */
  itemLabel?: string;
  /** Optional badge label on the first uploaded image */
  badgeLabel?: string;
  /** Image fit mode inside the preview frame; defaults to "cover" */
  previewFit?: "cover" | "contain";
  /** Called after images are uploaded or removed */
  onChange?: (images: UploadedImage[]) => void;
}

export function ImageUploader({
  tenantSlug,
  fieldName = "images",
  maxImages = 5,
  initialImages = [],
  itemLabel = "product image",
  badgeLabel,
  previewFit = "cover",
  onChange,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const didMountRef = useRef(false);
  const [images, setImages] = useState<UploadedImage[]>(initialImages);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    onChangeRef.current?.(images);
  }, [images]);

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files);
      if (images.length + fileArr.length > maxImages) {
        const msg = `You can upload a maximum of ${maxImages} images`;
        setError(msg);
        swal.warning("Upload Limit Reached", msg);
        return;
      }

      setUploading(true);
      setError(null);

      // Optimistic previews
      const previews: UploadedImage[] = fileArr.map((f) => ({
        url: "",
        mediaId: "",
        alt: f.name.replace(/\.[^.]+$/, ""),
        previewUrl: URL.createObjectURL(f),
      }));
      setImages((prev) => [...prev, ...previews]);
      const startIdx = images.length;

      try {
        const form = new FormData();
        for (const f of fileArr) form.append("file", f);

        const res = await fetch(`/api/admin/${tenantSlug}/media`, {
          method: "POST",
          body: form,
          credentials: "same-origin",
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (res.status === 401) {
            window.location.href = `/auth/login?redirect=${encodeURIComponent(window.location.pathname)}`;
            throw new Error("Session expired. Redirecting to sign in...");
          }
          throw new Error(data?.error?.message ?? `Upload failed (${res.status})`);
        }

        const data = await res.json() as {
          success: boolean;
          files: { url: string; mediaId: string; mime: string }[];
        };

        setImages((prev) => {
          const next = [...prev];
          data.files.forEach((f, i) => {
            const idx = startIdx + i;
            if (next[idx]) {
              // revoke old blob URL to avoid memory leak
              if (next[idx].previewUrl) URL.revokeObjectURL(next[idx].previewUrl!);
              next[idx] = { ...next[idx], url: f.url, mediaId: f.mediaId, previewUrl: undefined };
            }
          });
          return next;
        });
        swal.success(
          "Image Uploaded!",
          data.files.length === 1
            ? `${itemLabel.charAt(0).toUpperCase()}${itemLabel.slice(1)} uploaded and ready.`
            : `${data.files.length} ${itemLabel}s uploaded and ready.`,
          1800,
        );
      } catch (err: unknown) {
        // Remove optimistic previews on failure
        setImages((prev) => {
          const next = [...prev];
          previews.forEach((_, i) => {
            const idx = startIdx + i;
            if (next[idx]?.previewUrl) URL.revokeObjectURL(next[idx].previewUrl!);
            next.splice(startIdx, previews.length);
          });
          return next;
        });
        const errMsg = err instanceof Error ? err.message : "Upload failed";
        setError(errMsg);
        swal.error("Image Upload Failed", errMsg);
      } finally {
        setUploading(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [images.length, itemLabel, maxImages, tenantSlug],
  );

  const removeImage = useCallback((idx: number) => {
    setImages((prev) => {
      const next = [...prev];
      if (next[idx]?.previewUrl) URL.revokeObjectURL(next[idx].previewUrl!);
      next.splice(idx, 1);
      return next;
    });
    setError(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
    },
    [uploadFiles],
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const canUploadMore = images.length < maxImages && !uploading;

  return (
    <div className="space-y-3">
      {/* Hidden inputs — submitted with the form (avoid re-posting multi-MB base64 data URIs when mediaId is stored on server) */}
      {images.map((img, i) => {
        const compactUrl =
          img.url.startsWith("data:") && img.mediaId ? `media:${img.mediaId}` : img.url;
        return (
          <React.Fragment key={i}>
            <input type="hidden" name={`${fieldName}[${i}][url]`} value={compactUrl} />
            <input type="hidden" name={`${fieldName}[${i}][mediaId]`} value={img.mediaId} />
            <input type="hidden" name={`${fieldName}[${i}][alt]`} value={img.alt} />
          </React.Fragment>
        );
      })}

      {/* Drop zone */}
      {canUploadMore && (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={() => setDragging(false)}
          onClick={() => inputRef.current?.click()}
          className={[
            "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 cursor-pointer transition-colors",
            dragging
              ? "border-indigo-400 bg-indigo-50"
              : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50",
          ].join(" ")}
        >
          <UploadCloud className="w-8 h-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-600">
            {uploading ? "Uploading…" : "Drop images here or click to browse"}
          </p>
          <p className="text-xs text-slate-400">
            JPEG, PNG, WebP, GIF · max {maxImages} {maxImages === 1 ? "image" : "images"}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple={maxImages > 1}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) uploadFiles(e.target.files);
            }}
          />
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-sm text-red-600 font-medium flex items-center gap-1.5">
          <X className="w-4 h-4" /> {error}
        </p>
      )}

      {/* Thumbnail grid */}
      {images.length > 0 && (
        <div
          className={
            maxImages === 1
              ? previewFit === "contain"
                ? "grid grid-cols-1 max-w-[180px] gap-3"
                : "grid grid-cols-1 max-w-sm gap-3"
              : "grid grid-cols-3 sm:grid-cols-4 gap-3"
          }
        >
          {images.map((img, i) => {
            const src = img.previewUrl || img.url;
            const isLoading = !img.url && !!img.previewUrl;

            return (
              <div
                key={i}
                className={`relative group rounded-lg overflow-hidden border border-slate-200 ${
                  previewFit === "contain" ? "bg-slate-100" : "bg-slate-50"
                } ${
                  maxImages === 1 && previewFit !== "contain" ? "aspect-[4/3]" : "aspect-square"
                }`}
              >
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={img.alt}
                    className={
                      previewFit === "contain"
                        ? "w-full h-full object-contain p-3"
                        : "w-full h-full object-cover"
                    }
                  />
                ) : (
                  <div className="flex items-center justify-center w-full h-full">
                    <ImageIcon className="w-8 h-8 text-slate-300" />
                  </div>
                )}

                {isLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                    <Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
                  </div>
                )}

                {/* Remove button */}
                {!isLoading && (
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    className="absolute top-1 right-1 rounded-full bg-white/90 backdrop-blur p-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-100 shadow-sm"
                    aria-label="Remove image"
                  >
                    <X className="w-3.5 h-3.5 text-red-600" />
                  </button>
                )}

                {/* Primary badge */}
                {i === 0 && (
                  <span className="absolute bottom-1 left-1 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white leading-none">
                    {badgeLabel ?? (maxImages === 1 ? "Banner" : "Cover")}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
