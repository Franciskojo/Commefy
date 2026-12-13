"use server";

import { ObjectId } from "mongodb";
import { platformCollection } from "@/lib/db/collections";
import { tenantDb } from "@/lib/db/scoped";
import { requireTenantStaff } from "@/lib/auth/context";
import { updateProduct, archiveProduct, restoreProduct } from "@/features/products/service";
import { parseMajorToMinor } from "@/lib/money";
import { parseObjectId } from "@/lib/ids";
import { toPublicError } from "@/lib/errors";
import { setFlashAlert } from "@/lib/flash";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ProductImage } from "@/lib/db/types";

export async function updateProductAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const productIdStr = formData.get("productId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "product:update");
    const db = await tenantDb(tenant._id);
    const settings = await db.storeSettings.findOne({});
    const currency = settings?.currency || "USD";

    const productId = parseObjectId(productIdStr);
    const name = formData.get("name") as string;
    const slug = (formData.get("slug") as string) || undefined;
    const description = formData.get("description") as string;
    const brand = (formData.get("brand") as string) || undefined;
    const status = (formData.get("status") as "active" | "draft" | "archived") || "active";
    const featured = formData.get("featured") === "on";
    const sku = (formData.get("sku") as string) || undefined;
    const priceStr = formData.get("price") as string;
    const salePriceStr = (formData.get("salePrice") as string)?.trim();
    const stockStr = formData.get("stockOnHand") as string;

    const price = parseMajorToMinor(priceStr, currency);
    const salePrice = salePriceStr ? parseMajorToMinor(salePriceStr, currency) : null;
    const stockOnHand = stockStr !== null && stockStr !== "" ? parseInt(stockStr, 10) : undefined;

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

    const updated = await updateProduct({
      tenantId: tenant._id,
      actorUserId: staff.user._id,
      productId,
      name,
      slug,
      description,
      brand,
      status,
      featured,
      images,
      sku,
      price,
      salePrice,
      stockOnHand,
    });

    revalidatePath(`/admin/${tenantSlug}/products`);
    revalidatePath(`/admin/${tenantSlug}/products/${productIdStr}`);
    revalidatePath(`/store/${tenantSlug}`);
    revalidatePath(`/store/${tenantSlug}/products`);
    revalidatePath(`/store/${tenantSlug}/products/${updated.slug}`);
    await setFlashAlert({
      icon: "success",
      title: "Product Updated!",
      text: `${updated.name} has been saved.`,
    });
  } catch (err) {
    const pub = toPublicError(err);
    return { error: pub.body.message };
  }

  redirect(`/admin/${tenantSlug}/products`);
}

export async function archiveProductAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const productIdStr = formData.get("productId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return;

  await requireTenantStaff(tenant._id, "product:delete");
  const productId = parseObjectId(productIdStr);

  const staff = await requireTenantStaff(tenant._id, "product:delete");
  await archiveProduct({
    tenantId: tenant._id,
    actorUserId: staff.user._id,
    productId,
  });

  revalidatePath(`/admin/${tenantSlug}/products`);
  revalidatePath(`/store/${tenantSlug}`);
  revalidatePath(`/store/${tenantSlug}/products`);
  await setFlashAlert({
    icon: "success",
    title: "Product Archived!",
    text: "The product has been hidden from your public storefront.",
  });
  redirect(`/admin/${tenantSlug}/products`);
}

export async function restoreProductAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const productIdStr = formData.get("productId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "product:update");
    const productId = parseObjectId(productIdStr);

    await restoreProduct({
      tenantId: tenant._id,
      actorUserId: staff.user._id,
      productId,
    });

    revalidatePath(`/admin/${tenantSlug}/products`);
    revalidatePath(`/admin/${tenantSlug}/products/${productIdStr}`);
    revalidatePath(`/store/${tenantSlug}`);
    revalidatePath(`/store/${tenantSlug}/products`);

    return {
      success: true,
      message: "Product restored and published to your storefront.",
    };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}
