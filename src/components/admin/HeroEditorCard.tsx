"use client";

import React, { useState, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ImageUploader, type UploadedImage } from "@/components/admin/ImageUploader";
import {
  DEFAULT_HERO_BADGE,
  DEFAULT_HERO_CTA_LABEL,
  DEFAULT_HERO_SUBTITLE,
} from "@/lib/tenant/hero";
import type { HeroCtaTarget, HeroSettings } from "@/lib/db/types";
import {
  Sparkles,
  ArrowRight,
  MessageCircle,
  ShieldCheck,
  Truck,
  ImageIcon,
} from "lucide-react";

interface HeroEditorCardProps {
  tenantSlug: string;
  storeName: string;
  tagline?: string;
  primaryColor: string;
  accentColor: string;
  initialHero?: HeroSettings;
  initialHeroImageUrl?: string;
}

export function HeroEditorCard({
  tenantSlug,
  storeName,
  tagline,
  primaryColor,
  accentColor,
  initialHero,
  initialHeroImageUrl,
}: HeroEditorCardProps) {
  const [badge, setBadge] = useState(initialHero?.badge ?? "");
  const [headline, setHeadline] = useState(initialHero?.headline ?? "");
  const [subtitle, setSubtitle] = useState(initialHero?.subtitle ?? "");
  const [ctaLabel, setCtaLabel] = useState(initialHero?.ctaLabel ?? "");
  const [ctaTarget, setCtaTarget] = useState<HeroCtaTarget>(initialHero?.ctaTarget ?? "products");
  const [showWhatsAppCta, setShowWhatsAppCta] = useState(initialHero?.showWhatsAppCta ?? true);
  const [showTrustStrip, setShowTrustStrip] = useState(initialHero?.showTrustStrip ?? true);
  const [heroPreviewSrc, setHeroPreviewSrc] = useState(initialHeroImageUrl ?? "");

  const handleHeroImagesChange = useCallback((imgs: UploadedImage[]) => {
    const first = imgs[0];
    setHeroPreviewSrc(first ? first.previewUrl || first.url || "" : "");
  }, []);

  const previewBadge = badge.trim() || DEFAULT_HERO_BADGE;
  const previewHeadline = headline.trim() || storeName;
  const previewSubtitle = subtitle.trim() || tagline?.trim() || DEFAULT_HERO_SUBTITLE;
  const previewCtaLabel = ctaLabel.trim() || DEFAULT_HERO_CTA_LABEL;

  const initialHeroImages: UploadedImage[] = initialHeroImageUrl
    ? [{ url: initialHeroImageUrl, mediaId: "", alt: "Hero banner" }]
    : [];

  return (
    <Card className="shadow-sm border-slate-200">
      <CardHeader className="flex flex-row items-center gap-3 border-b border-slate-100 bg-slate-50/50 pb-4">
        <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <CardTitle className="text-lg">Storefront Hero Section</CardTitle>
          <p className="text-xs text-slate-500">
            Customize the top banner, headline, call-to-action, and hero image shown on your homepage.
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-6">
        <input type="hidden" name="heroSectionPresent" value="1" />

        {/* Live Hero Preview */}
        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live Preview
          </span>
          <div className="relative overflow-hidden rounded-xl bg-slate-950 text-white p-5 sm:p-6 border border-slate-800">
            <div
              className="absolute -top-20 -right-16 w-48 h-48 rounded-full blur-3xl opacity-30 pointer-events-none"
              style={{ backgroundColor: primaryColor }}
            />
            <div
              className="absolute -bottom-20 -left-16 w-48 h-48 rounded-full blur-3xl opacity-20 pointer-events-none"
              style={{ backgroundColor: accentColor }}
            />

            <div className="relative grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-7 space-y-3 min-w-0">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/10 text-[10px] font-semibold uppercase tracking-wider text-slate-200">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: accentColor }}
                  />
                  <span className="truncate max-w-[200px]">{previewBadge}</span>
                </div>

                <h3 className="text-xl sm:text-2xl font-black tracking-tight leading-tight break-words">
                  {previewHeadline}
                </h3>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-3">
                  {previewSubtitle}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold shadow-md"
                    style={{ backgroundColor: primaryColor }}
                  >
                    {previewCtaLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>

                  {showWhatsAppCta && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/90 text-white text-xs font-semibold">
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      Chat on WhatsApp
                    </span>
                  )}
                </div>

                {showTrustStrip && (
                  <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                      Verified Merchant
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3 h-3 text-sky-400 shrink-0" />
                      Tracked Delivery
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                      Fresh Arrivals
                    </span>
                  </div>
                )}
              </div>

              <div className="md:col-span-5">
                {heroPreviewSrc ? (
                  <div className="relative aspect-[4/3] rounded-lg overflow-hidden border border-white/15 bg-slate-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={heroPreviewSrc}
                      alt="Hero banner preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-[4/3] rounded-lg border border-dashed border-white/20 bg-slate-900/70 flex flex-col items-center justify-center p-4 text-center gap-1.5">
                    <ImageIcon className="w-6 h-6 text-slate-500" />
                    <span className="text-[11px] font-semibold text-slate-300">
                      Auto: Featured Product Spotlight
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Upload a banner below to replace
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Editable Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Eyebrow Badge Text"
            name="heroBadge"
            maxLength={60}
            value={badge}
            onChange={(e) => setBadge(e.target.value)}
            placeholder={DEFAULT_HERO_BADGE}
            helperText="Short label above the main headline."
          />
          <Input
            label="Main Headline"
            name="heroHeadline"
            maxLength={140}
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder={storeName}
            helperText="Leave blank to use your store display name."
          />
        </div>

        <div>
          <label
            htmlFor="hero-subtitle"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Hero Subtitle
          </label>
          <textarea
            id="hero-subtitle"
            name="heroSubtitle"
            rows={3}
            maxLength={400}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder={tagline?.trim() || DEFAULT_HERO_SUBTITLE}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank to fall back to your store tagline or default description.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Primary Button Text"
            name="heroCtaLabel"
            maxLength={50}
            value={ctaLabel}
            onChange={(e) => setCtaLabel(e.target.value)}
            placeholder={DEFAULT_HERO_CTA_LABEL}
          />
          <div>
            <label
              htmlFor="hero-cta-target"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Primary Button Link
            </label>
            <select
              id="hero-cta-target"
              name="heroCtaTarget"
              value={ctaTarget}
              onChange={(e) => setCtaTarget(e.target.value as HeroCtaTarget)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            >
              <option value="products">All Products (/products)</option>
              <option value="about">About Us (/about)</option>
              <option value="contact">Contact Us (/contact)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Hero Banner Image
          </label>
          <ImageUploader
            tenantSlug={tenantSlug}
            fieldName="heroImage"
            maxImages={1}
            itemLabel="hero banner"
            initialImages={initialHeroImages}
            onChange={handleHeroImagesChange}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            Optional. Leave empty to automatically highlight your first featured product.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              name="heroShowWhatsAppCta"
              checked={showWhatsAppCta}
              onChange={(e) => setShowWhatsAppCta(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Show WhatsApp button (when number is set)</span>
          </label>

          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              name="heroShowTrustStrip"
              checked={showTrustStrip}
              onChange={(e) => setShowTrustStrip(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Show trust badges strip</span>
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
