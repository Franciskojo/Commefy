"use client";

import React, { useState } from "react";
import { Copy, Check, Share2 } from "lucide-react";
import { buildProductWhatsAppShareUrl } from "@/lib/whatsapp";

export function ProductShareActions({
  productPath,
  productName,
  formattedPrice,
  storeName,
}: {
  productPath: string;
  productName: string;
  formattedPrice: string;
  storeName: string;
}) {
  const [copied, setCopied] = useState(false);

  const getFullUrl = () => {
    if (/^https?:\/\//i.test(productPath)) return productPath;
    if (typeof window === "undefined") return productPath;
    return `${window.location.origin}${productPath}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getFullUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleWhatsAppShare = () => {
    const shareUrl = buildProductWhatsAppShareUrl({
      productName,
      formattedPrice,
      productUrl: getFullUrl(),
      storeName,
    });
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleCopy}
        title="Copy Product Link"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" /> Link
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleWhatsAppShare}
        title="Share Product to WhatsApp Status or Chat"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 transition-colors cursor-pointer"
      >
        <Share2 className="w-3.5 h-3.5" /> WhatsApp
      </button>
    </div>
  );
}
