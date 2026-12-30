import { describe, it, expect } from "vitest";
import {
  DEFAULT_HERO_BADGE,
  DEFAULT_HERO_CTA_LABEL,
  DEFAULT_HERO_SUBTITLE,
  normalizeHeroInput,
  resolveHeroContent,
} from "@/lib/tenant/hero";

describe("Storefront Hero Settings Helpers", () => {
  it("trims, bounds lengths, validates ctaTarget, and preserves explicit booleans", () => {
    const normalized = normalizeHeroInput({
      badge: `  ${"B".repeat(80)}  `,
      headline: `  ${"H".repeat(200)}  `,
      subtitle: `  ${"S".repeat(500)}  `,
      ctaLabel: `  ${"C".repeat(80)}  `,
      // @ts-expect-error testing runtime fallback for invalid CTA target
      ctaTarget: "https://evil.example",
      showWhatsAppCta: false,
      showTrustStrip: true,
    });

    expect(normalized.badge).toHaveLength(60);
    expect(normalized.headline).toHaveLength(140);
    expect(normalized.subtitle).toHaveLength(400);
    expect(normalized.ctaLabel).toHaveLength(50);
    expect(normalized.ctaTarget).toBe("products");
    expect(normalized.showWhatsAppCta).toBe(false);
    expect(normalized.showTrustStrip).toBe(true);
  });

  it("omits undefined fields during normalization", () => {
    expect(normalizeHeroInput({ badge: "  New Drop  " })).toEqual({ badge: "New Drop" });
  });

  it("falls back to storeName, tagline, and defaults when hero fields are blank or unset", () => {
    expect(resolveHeroContent({ storeName: "Winners Shop" })).toEqual({
      badge: DEFAULT_HERO_BADGE,
      headline: "Winners Shop",
      subtitle: DEFAULT_HERO_SUBTITLE,
      ctaLabel: DEFAULT_HERO_CTA_LABEL,
      ctaPath: "/products",
      showWhatsAppCta: true,
      showTrustStrip: true,
    });

    expect(
      resolveHeroContent({
        storeName: "Winners Shop",
        tagline: "  Built for everyday champions  ",
        hero: { badge: "   ", headline: "", subtitle: " " },
      }),
    ).toEqual({
      badge: DEFAULT_HERO_BADGE,
      headline: "Winners Shop",
      subtitle: "Built for everyday champions",
      ctaLabel: DEFAULT_HERO_CTA_LABEL,
      ctaPath: "/products",
      showWhatsAppCta: true,
      showTrustStrip: true,
    });
  });

  it("maps valid ctaTarget values and honors visibility toggles", () => {
    expect(
      resolveHeroContent({
        storeName: "Winners Shop",
        hero: {
          badge: "Seasonal Sale",
          headline: "Up to 40% Off Essentials",
          subtitle: "Shop limited-run favorites while stocks last.",
          ctaLabel: "Our Story",
          ctaTarget: "about",
          showWhatsAppCta: false,
          showTrustStrip: false,
        },
      }),
    ).toEqual({
      badge: "Seasonal Sale",
      headline: "Up to 40% Off Essentials",
      subtitle: "Shop limited-run favorites while stocks last.",
      ctaLabel: "Our Story",
      ctaPath: "/about",
      showWhatsAppCta: false,
      showTrustStrip: false,
    });

    expect(
      resolveHeroContent({
        storeName: "Winners Shop",
        hero: { ctaTarget: "contact" },
      }).ctaPath,
    ).toBe("/contact");
  });
});
