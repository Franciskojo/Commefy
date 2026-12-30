/**
 * Pure WhatsApp deep-link builders for conversational & social commerce.
 */

/**
 * Strips formatting characters and normalizes phone numbers into international digits for `https://wa.me/<digits>`.
 * Returns null if fewer than 8 digits remain.
 */
export function normalizeWhatsAppPhone(raw?: string | null, defaultCountryDialCode = "234"): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  // Convert local leading-0 format (e.g. 08012345678 -> 2348012345678) when no explicit "+" was supplied
  if (!trimmed.startsWith("+") && digits.startsWith("0") && digits.length === 11) {
    digits = `${defaultCountryDialCode}${digits.slice(1)}`;
  }

  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function buildProductWhatsAppOrderUrl(params: {
  whatsappPhone: string;
  storeName: string;
  productName: string;
  variantTitle?: string;
  quantity: number;
  formattedUnitPrice: string;
  formattedTotal: string;
  productUrl?: string;
}): string | null {
  const digits = normalizeWhatsAppPhone(params.whatsappPhone);
  if (!digits) return null;

  const variantLabel =
    params.variantTitle && params.variantTitle !== "Default Option"
      ? ` (${params.variantTitle})`
      : "";

  const lines = [
    `Hello ${params.storeName}! 👋`,
    `I would like to order:`,
    `• *${params.productName}${variantLabel}* × ${params.quantity}`,
    `• Price: ${params.formattedUnitPrice} (Total: *${params.formattedTotal}*)`,
    ...(params.productUrl ? [`• Link: ${params.productUrl}`] : []),
  ];

  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function buildProductWhatsAppShareUrl(params: {
  productName: string;
  formattedPrice: string;
  productUrl: string;
  storeName?: string;
}): string {
  const header = params.storeName
    ? `*${params.productName}* from ${params.storeName}`
    : `*${params.productName}*`;
  const text = `${header} — ${params.formattedPrice}\nOrder online here: ${params.productUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildOrderReceiptWhatsAppUrl(params: {
  whatsappPhone: string;
  storeName: string;
  orderNumber: number;
  customerName: string;
  formattedTotal: string;
  isPaid: boolean;
  isCod?: boolean;
  itemCount: number;
}): string | null {
  const digits = normalizeWhatsAppPhone(params.whatsappPhone);
  if (!digits) return null;

  const paymentBadge = params.isPaid
    ? "Paid ✅"
    : params.isCod
      ? "Payment on Delivery 🚚"
      : "Pending Payment";
  const lines = [
    `Hello ${params.storeName}! 👋`,
    `I just placed *Order #${params.orderNumber}* on your store.`,
    `• Customer: ${params.customerName}`,
    `• Items: ${params.itemCount}`,
    `• Total: *${params.formattedTotal}* (${paymentBadge})`,
  ];

  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join("\n"))}`;
}
