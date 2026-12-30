"use server";

import { ObjectId } from "mongodb";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { updateStoreBranding } from "@/features/tenants/service";
import { HERO_CTA_TARGETS } from "@/lib/tenant/hero";
import type { HeroCtaTarget, HeroSettings } from "@/lib/db/types";
import { toPublicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";

async function resolveUploadedMediaUrl(
  tenantId: ObjectId,
  rawUrl: string | null | undefined,
  mediaIdStr: string | null | undefined,
): Promise<string> {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("media:") || trimmed.startsWith("data:")) {
    if (!mediaIdStr || !ObjectId.isValid(mediaIdStr)) {
      return "";
    }
    const { tenantDb } = await import("@/lib/db/scoped");
    const db = await tenantDb(tenantId);
    const mediaDoc = await db.media.findOne({ _id: new ObjectId(mediaIdStr) });
    if (!mediaDoc?.url) return "";
    if (mediaDoc.url.startsWith("https://")) return mediaDoc.url;
    if (mediaDoc.url.startsWith("data:")) return `/api/media/${mediaDoc._id.toHexString()}`;
    return "";
  }

  return trimmed;
}

export async function saveStoreLogoAction(params: {
  tenantSlug: string;
  url: string;
  mediaId?: string;
}): Promise<{ success?: boolean; logoUrl?: string; error?: string }> {
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: params.tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "store:update");
    const resolvedLogoUrl = await resolveUploadedMediaUrl(
      tenant._id,
      params.url,
      params.mediaId,
    );

    await updateStoreBranding({
      tenantId: tenant._id,
      actorUserId: staff.user._id,
      logoUrl: resolvedLogoUrl,
    });

    revalidatePath(`/admin/${params.tenantSlug}`, "layout");
    revalidatePath(`/admin/${params.tenantSlug}/settings`);
    revalidatePath(`/store/${params.tenantSlug}`, "layout");

    return { success: true, logoUrl: resolvedLogoUrl };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function updateSettingsAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "store:update");

    const storeName = formData.get("storeName") as string;
    const tagline = formData.get("tagline") as string;
    const currencyRaw = (formData.get("currency") as string | null)?.toUpperCase();
    const validCurrencies = ["NGN", "GHS", "KES", "ZAR", "USD", "GBP", "EUR"] as const;
    const currency = validCurrencies.includes(currencyRaw as any)
      ? (currencyRaw as (typeof validCurrencies)[number])
      : undefined;
    const primaryColor = formData.get("primaryColor") as string;
    const accentColor = formData.get("accentColor") as string;

    let logoUrl: string | undefined;
    if (formData.get("logoSectionPresent") === "1") {
      const rawLogoUrl = formData.get("logoImage[0][url]") as string | null;
      const logoMediaIdStr = formData.get("logoImage[0][mediaId]") as string | null;
      logoUrl = await resolveUploadedMediaUrl(tenant._id, rawLogoUrl, logoMediaIdStr);
    } else {
      logoUrl = (formData.get("logoUrl") as string | null) ?? undefined;
    }

    let heroImageUrl: string | undefined;
    let hero: HeroSettings | undefined;
    if (formData.get("heroSectionPresent") === "1") {
      const rawHeroImageUrl = formData.get("heroImage[0][url]") as string | null;
      const heroMediaIdStr = formData.get("heroImage[0][mediaId]") as string | null;
      heroImageUrl = await resolveUploadedMediaUrl(tenant._id, rawHeroImageUrl, heroMediaIdStr);

      const ctaTargetRaw = formData.get("heroCtaTarget") as string | null;
      const ctaTarget: HeroCtaTarget = (HERO_CTA_TARGETS as readonly string[]).includes(
        ctaTargetRaw || "",
      )
        ? (ctaTargetRaw as HeroCtaTarget)
        : "products";

      hero = {
        badge: (formData.get("heroBadge") as string | null) ?? "",
        headline: (formData.get("heroHeadline") as string | null) ?? "",
        subtitle: (formData.get("heroSubtitle") as string | null) ?? "",
        ctaLabel: (formData.get("heroCtaLabel") as string | null) ?? "",
        ctaTarget,
        showWhatsAppCta: formData.get("heroShowWhatsAppCta") === "on",
        showTrustStrip: formData.get("heroShowTrustStrip") === "on",
      };
    }

    const contactEmail = formData.get("contactEmail") as string | null;
    const contactPhone = formData.get("contactPhone") as string | null;
    const contactWhatsapp = formData.get("contactWhatsapp") as string | null;
    const contactAddress = formData.get("contactAddress") as string | null;

    const policyAbout = formData.get("policyAbout") as string | null;
    const policyPrivacy = formData.get("policyPrivacy") as string | null;
    const policyTerms = formData.get("policyTerms") as string | null;
    const policyShipping = formData.get("policyShipping") as string | null;

    await updateStoreBranding({
      tenantId: tenant._id,
      actorUserId: staff.user._id,
      storeName,
      tagline,
      currency,
      primaryColor,
      accentColor,
      logoUrl,
      heroImageUrl,
      hero,
      contact: {
        email: contactEmail ?? undefined,
        phone: contactPhone ?? undefined,
        whatsapp: contactWhatsapp ?? undefined,
        address: contactAddress ?? undefined,
      },
      policies: {
        about: policyAbout ?? undefined,
        privacy: policyPrivacy ?? undefined,
        terms: policyTerms ?? undefined,
        shippingReturns: policyShipping ?? undefined,
      },
    });

    revalidatePath(`/admin/${tenantSlug}`, "layout");
    revalidatePath(`/admin/${tenantSlug}/settings`);
    revalidatePath(`/store/${tenantSlug}`, "layout");
    revalidatePath(`/store/${tenantSlug}/about`);
    revalidatePath(`/store/${tenantSlug}/contact`);
    revalidatePath(`/store/${tenantSlug}/policies/privacy`);
    revalidatePath(`/store/${tenantSlug}/policies/terms`);
    revalidatePath(`/store/${tenantSlug}/policies/shipping-returns`);
    return { success: true };
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }
}
