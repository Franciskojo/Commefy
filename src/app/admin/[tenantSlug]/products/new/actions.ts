"use server";

import { ObjectId } from "mongodb";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { createProduct } from "@/features/products/service";
import { parseMajorToMinor } from "@/lib/money";
import { safeImageUrl } from "@/lib/security/sanitize";
import { Errors, toPublicError } from "@/lib/errors";
import { setFlashAlert } from "@/lib/flash";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ProductImage } from "@/lib/db/types";

export async function createProductAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "product:create");
    const { tenantDb } = await import("@/lib/db/scoped");
    const db = await tenantDb(tenant._id);
    const settings = await db.storeSettings.findOne({});
    const currency = settings?.currency || "USD";

    const name = formData.get("name") as string;
    const description = formData.get("description") as string;
    const brand = formData.get("brand") as string;
    const sku = (formData.get("sku") as string) || `SKU-${Date.now()}`;
    const priceStr = formData.get("price") as string;
    const salePriceStr = formData.get("salePrice") as string;
    const initialStockStr = formData.get("initialStock") as string;
    const imageUrl = formData.get("imageUrl") as string | null;

    const price = parseMajorToMinor(priceStr, currency);
    const salePrice = salePriceStr ? parseMajorToMinor(salePriceStr, currency) : undefined;
    const initialStock = parseInt(initialStockStr || "10", 10);

    // Parse uploaded images from ImageUploader (`images[i][url]`, `images[i][mediaId]`, `images[i][alt]`)
    const images: ProductImage[] = [];
    for (let i = 0; i < 10; i++) {
      let url = formData.get(`images[${i}][url]`) as string | null;
      if (!url) continue;
      const mediaIdStr = formData.get(`images[${i}][mediaId]`) as string | null;
      const alt = ((formData.get(`images[${i}][alt]`) as string | null) || name).trim();
      const mediaObjectId =
        mediaIdStr && ObjectId.isValid(mediaIdStr) ? new ObjectId(mediaIdStr) : undefined;

      if (url.startsWith("media:") && mediaObjectId) {
        const mediaDoc = await db.media.findOne({ _id: mediaObjectId });
        if (mediaDoc?.url) {
          url = mediaDoc.url;
        } else {
          continue;
        }
      }

      images.push({
        url,
        alt,
        ...(mediaObjectId ? { mediaId: mediaObjectId } : {}),
      });
    }

    // Fallback if legacy imageUrl was provided
    if (images.length === 0 && imageUrl && imageUrl.trim()) {
      const cleanLegacyUrl = safeImageUrl(imageUrl);
      if (!cleanLegacyUrl) {
        throw Errors.validation("Product image URL must be a valid https:// URL or relative / path");
      }
      images.push({ url: cleanLegacyUrl, alt: name });
    }

    await createProduct({
      tenantId: tenant._id,
      actorUserId: staff.user._id,
      name,
      description,
      brand,
      variants: [
        {
          sku,
          title: "Default Option",
          options: {},
          price,
          salePrice,
          initialStock,
        },
      ],
      images,
    });

    revalidatePath(`/admin/${tenantSlug}/products`);
    revalidatePath(`/store/${tenantSlug}`);
    await setFlashAlert({
      icon: "success",
      title: "Product Published!",
      text: `${name} is now live in your catalog.`,
    });
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }

  redirect(`/admin/${tenantSlug}/products`);
}
