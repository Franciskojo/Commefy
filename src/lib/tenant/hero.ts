import type { HeroCtaTarget, HeroSettings } from "@/lib/db/types";

export const DEFAULT_HERO_BADGE = "Official Storefront";
export const DEFAULT_HERO_CTA_LABEL = "Shop Collection";
export const DEFAULT_HERO_SUBTITLE =
  "Discover curated products crafted with quality materials, transparent pricing, and fast local delivery.";

export const HERO_CTA_TARGETS = ["products", "about", "contact"] as const;

const HERO_CTA_PATHS: Record<HeroCtaTarget, string> = {
  products: "/products",
  about: "/about",
  contact: "/contact",
};

/**
 * Normalizes and bounds merchant-supplied hero section settings before persistence.
 */
export function normalizeHeroInput(input: HeroSettings): HeroSettings {
  const normalized: HeroSettings = {};

  if (input.badge !== undefined) {
    normalized.badge = input.badge.trim().slice(0, 60);
  }
  if (input.headline !== undefined) {
    normalized.headline = input.headline.trim().slice(0, 140);
  }
  if (input.subtitle !== undefined) {
    normalized.subtitle = input.subtitle.trim().slice(0, 400);
  }
  if (input.ctaLabel !== undefined) {
    normalized.ctaLabel = input.ctaLabel.trim().slice(0, 50);
  }
  if (input.ctaTarget !== undefined) {
    normalized.ctaTarget = (HERO_CTA_TARGETS as readonly string[]).includes(input.ctaTarget)
      ? input.ctaTarget
      : "products";
  }
  if (typeof input.showWhatsAppCta === "boolean") {
    normalized.showWhatsAppCta = input.showWhatsAppCta;
  }
  if (typeof input.showTrustStrip === "boolean") {
    normalized.showTrustStrip = input.showTrustStrip;
  }

  return normalized;
}

/**
 * Resolves storefront hero content with safe defaults when optional fields are blank or unset.
 */
export function resolveHeroContent(params: {
  storeName: string;
  tagline?: string;
  hero?: HeroSettings;
}): {
  badge: string;
  headline: string;
  subtitle: string;
  ctaLabel: string;
  ctaPath: string;
  showWhatsAppCta: boolean;
  showTrustStrip: boolean;
} {
  const hero = params.hero;
  const ctaTarget: HeroCtaTarget =
    hero?.ctaTarget && (HERO_CTA_TARGETS as readonly string[]).includes(hero.ctaTarget)
      ? hero.ctaTarget
      : "products";

  return {
    badge: hero?.badge?.trim() || DEFAULT_HERO_BADGE,
    headline: hero?.headline?.trim() || params.storeName,
    subtitle: hero?.subtitle?.trim() || params.tagline?.trim() || DEFAULT_HERO_SUBTITLE,
    ctaLabel: hero?.ctaLabel?.trim() || DEFAULT_HERO_CTA_LABEL,
    ctaPath: HERO_CTA_PATHS[ctaTarget],
    showWhatsAppCta: hero?.showWhatsAppCta ?? true,
    showTrustStrip: hero?.showTrustStrip ?? true,
  };
}
