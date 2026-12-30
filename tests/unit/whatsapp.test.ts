import { describe, it, expect } from "vitest";
import {
  normalizeWhatsAppPhone,
  buildProductWhatsAppOrderUrl,
  buildProductWhatsAppShareUrl,
  buildOrderReceiptWhatsAppUrl,
} from "@/lib/whatsapp";

describe("WhatsApp Commerce Deep-Link Builders", () => {
  it("normalizes international and local Nigerian phone numbers", () => {
    expect(normalizeWhatsAppPhone("+234 801 234 5678")).toBe("2348012345678");
    expect(normalizeWhatsAppPhone("08012345678")).toBe("2348012345678");
    expect(normalizeWhatsAppPhone("+233-24-123-4567")).toBe("233241234567");
    expect(normalizeWhatsAppPhone("123")).toBeNull();
    expect(normalizeWhatsAppPhone("")).toBeNull();
  });

  it("builds pre-filled product WhatsApp order link", () => {
    const url = buildProductWhatsAppOrderUrl({
      whatsappPhone: "08099887766",
      storeName: "Lagos Luxe",
      productName: "Cashmere Blazer",
      variantTitle: "Large / Navy",
      quantity: 2,
      formattedUnitPrice: "₦45,000.00",
      formattedTotal: "₦90,000.00",
      productUrl: "https://commefy.com/store/lagos-luxe/products/cashmere-blazer",
    });

    expect(url).toContain("https://wa.me/2348099887766?text=");
    const decoded = decodeURIComponent(url!.split("text=")[1]);
    expect(decoded).toContain("Lagos Luxe");
    expect(decoded).toContain("Cashmere Blazer (Large / Navy)");
    expect(decoded).toContain("₦90,000.00");
  });

  it("builds merchant WhatsApp social share link and post-order receipt link", () => {
    const shareUrl = buildProductWhatsAppShareUrl({
      productName: "Wireless Keyboard",
      formattedPrice: "₦25,000.00",
      productUrl: "https://commefy.com/store/tech/products/keyboard",
      storeName: "Tech Hub",
    });
    expect(shareUrl).toContain("https://wa.me/?text=");

    const receiptUrl = buildOrderReceiptWhatsAppUrl({
      whatsappPhone: "+2348011112222",
      storeName: "Tech Hub",
      orderNumber: 1042,
      customerName: "Ada Lovelace",
      formattedTotal: "₦25,000.00",
      isPaid: true,
      itemCount: 1,
    });
    expect(receiptUrl).toContain("https://wa.me/2348011112222?text=");
    expect(decodeURIComponent(receiptUrl!)).toContain("Order #1042");
    expect(decodeURIComponent(receiptUrl!)).toContain("Paid ✅");

    const codReceiptUrl = buildOrderReceiptWhatsAppUrl({
      whatsappPhone: "+233241112222",
      storeName: "Accra Finds",
      orderNumber: 2051,
      customerName: "Kofi Mensah",
      formattedTotal: "GH₵350.00",
      isPaid: false,
      isCod: true,
      itemCount: 2,
    });
    expect(codReceiptUrl).toContain("https://wa.me/233241112222?text=");
    expect(decodeURIComponent(codReceiptUrl!)).toContain("Order #2051");
    expect(decodeURIComponent(codReceiptUrl!)).toContain("Payment on Delivery 🚚");
  });
});
