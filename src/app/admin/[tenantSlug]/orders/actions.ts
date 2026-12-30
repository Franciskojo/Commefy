"use server";

import { revalidatePath } from "next/cache";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { parseObjectId } from "@/lib/ids";
import { toPublicError } from "@/lib/errors";
import {
  collectCodOrderPayment,
  updateMerchantOrderStatus,
} from "@/features/checkout/service";

export async function collectCodPaymentAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const orderIdStr = formData.get("orderId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "order:update");
    const orderId = parseObjectId(orderIdStr);
    await collectCodOrderPayment({
      tenantId: tenant._id,
      orderId,
      actorUserId: staff.user._id,
      markDelivered: true,
    });
    revalidatePath(`/admin/${tenantSlug}/orders`);
    return { success: true, message: "Order marked as paid and delivered." };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function markOrderShippedAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const orderIdStr = formData.get("orderId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "order:update");
    const orderId = parseObjectId(orderIdStr);
    await updateMerchantOrderStatus({
      tenantId: tenant._id,
      orderId,
      actorUserId: staff.user._id,
      nextStatus: "shipped",
    });
    revalidatePath(`/admin/${tenantSlug}/orders`);
    return { success: true, message: "Order marked as shipped." };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}

export async function cancelOrderAction(formData: FormData) {
  const tenantSlug = formData.get("tenantSlug") as string;
  const orderIdStr = formData.get("orderId") as string;

  const tenantsCol = await platformCollection("tenants");
  const tenant = await tenantsCol.findOne({ slug: tenantSlug });
  if (!tenant) return { error: "Tenant not found" };

  try {
    const staff = await requireTenantStaff(tenant._id, "order:cancel");
    const orderId = parseObjectId(orderIdStr);
    await updateMerchantOrderStatus({
      tenantId: tenant._id,
      orderId,
      actorUserId: staff.user._id,
      nextStatus: "cancelled",
      reason: "Cancelled by merchant",
    });
    revalidatePath(`/admin/${tenantSlug}/orders`);
    return { success: true, message: "Order cancelled and stock restocked." };
  } catch (err) {
    return { error: toPublicError(err).body.message };
  }
}
