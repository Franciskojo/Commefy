import React from "react";
import Link from "next/link";
import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { listProducts, listCategories } from "@/features/products/service";
import { tenantDb } from "@/lib/db/scoped";
import { formatMoney } from "@/lib/money";
import { safeImageUrl } from "@/lib/security/sanitize";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";
import { ProductCard } from "@/components/storefront/ProductCard";
import { ArrowRight, Sparkles, ShoppingBag, ShieldCheck, Truck, MessageCircle } from "lucide-react";

export default async function StorefrontHomePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await resolveStorefrontTenant(slug);
  const db = await tenantDb(tenant._id);
  const settings = await db.storeSettings.findOne({});

  const currency = settings?.currency || "USD";
  const primaryColor = settings?.branding?.primaryColor || "#4f46e5";
  const accentColor = settings?.branding?.accentColor || "#06b6d4";
  const storeName = settings?.storeName || tenant.name;
  const heroImageUrl = safeImageUrl(settings?.branding?.heroImageUrl);
  const whatsappDigits = normalizeWhatsAppPhone(settings?.contact?.whatsapp);
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        `Hi ${storeName}, I would like to inquire about your products.`,
      )}`
    : null;

  // Fetch featured products and categories
  const [{ products: featuredProducts }, categories] = await Promise.all([
    listProducts({ tenantId: tenant._id, featured: true, limit: 8 }),
    listCategories(tenant._id),
  ]);

  // If no featured products, fetch latest
  const productsToShow =
    featuredProducts.length > 0
      ? featuredProducts
      : (await listProducts({ tenantId: tenant._id, limit: 8 })).products;

  const heroProduct = productsToShow.find((p) => Boolean(p.images?.[0]?.url)) || null;
  const heroProductVariant = heroProduct?.variants?.[0];
  const heroProductPrice =
    heroProductVariant?.salePrice !== undefined &&
    heroProductVariant.salePrice < heroProductVariant.price
      ? heroProductVariant.salePrice
      : heroProduct?.priceMin ?? 0;

  return (
    <div className="space-y-14 sm:space-y-20 pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-slate-950 text-white py-12 sm:py-16 lg:py-24">
        {/* Ambient Gradient Blobs */}
        <div
          className="absolute -top-40 -right-32 w-80 h-80 sm:w-96 sm:h-96 rounded-full blur-3xl opacity-25 pointer-events-none"
          style={{ backgroundColor: primaryColor }}
        />
        <div
          className="absolute -bottom-40 -left-32 w-80 h-80 sm:w-96 sm:h-96 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: accentColor }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12">
          {/* Hero Copy & CTAs */}
          <div className="lg:col-span-7 min-w-0 text-center lg:text-left space-y-5 sm:space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/10 backdrop-blur-md text-xs font-semibold uppercase tracking-wider text-slate-200">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <span>Official Storefront</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08] break-words">
              {storeName}
            </h1>

            <p className="text-base sm:text-lg text-slate-300 font-normal leading-relaxed max-w-xl mx-auto lg:mx-0">
              {settings?.tagline ||
                "Discover curated products crafted with quality materials, transparent pricing, and fast local delivery."}
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-2">
              <Link
                href={`/store/${slug}/products`}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3.5 rounded-xl text-white font-bold text-sm sm:text-base shadow-lg hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: primaryColor }}
              >
                Shop Collection
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
              </Link>

              <Link
                href={`/store/${slug}/about`}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-semibold text-sm sm:text-base transition-colors"
              >
                About {storeName}
              </Link>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Chat on WhatsApp</span>
                </a>
              )}
            </div>

            {/* Trust Strip */}
            <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                Verified Merchant
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-sky-400 shrink-0" />
                Tracked Delivery
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                {productsToShow.length > 0
                  ? `${productsToShow.length}+ Curated Item${productsToShow.length === 1 ? "" : "s"}`
                  : "Fresh Arrivals"}
              </span>
            </div>
          </div>

          {/* Hero Visual: Tier 1 Custom Hero Image -> Tier 2 Featured Product Spotlight -> Tier 3 Clean Store Card */}
          <div className="lg:col-span-5 min-w-0">
            {heroImageUrl ? (
              <div className="relative w-full max-w-lg mx-auto aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-slate-900">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={heroImageUrl}
                  alt={storeName}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-5 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Featured Storefront
                    </p>
                    <p className="text-base font-extrabold text-white truncate">{storeName}</p>
                  </div>
                  <Link
                    href={`/store/${slug}/products`}
                    className="shrink-0 inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold text-white shadow-md hover:brightness-110 transition-all"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Browse <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ) : heroProduct ? (
              <Link
                href={`/store/${slug}/products/${heroProduct.slug}`}
                className="group block relative w-full max-w-md mx-auto rounded-2xl overflow-hidden border border-white/15 bg-slate-900/90 shadow-2xl hover:border-white/30 transition-all"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={heroProduct.images[0].url}
                    alt={heroProduct.images[0].alt || heroProduct.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <span
                    className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider text-white shadow-md"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Featured Spotlight
                  </span>
                </div>
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3 bg-slate-900/95 border-t border-white/10">
                  <div className="min-w-0">
                    {heroProduct.brand && (
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">
                        {heroProduct.brand}
                      </p>
                    )}
                    <h3 className="text-base font-bold text-white truncate">{heroProduct.name}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base sm:text-lg font-black text-white">
                      {formatMoney(heroProductPrice, currency)}
                    </p>
                    <span className="text-[11px] font-semibold text-indigo-300 group-hover:text-white inline-flex items-center gap-1">
                      View item <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </Link>
            ) : (
              <div className="relative w-full max-w-md mx-auto rounded-2xl bg-gradient-to-tr from-slate-900 to-slate-800/80 p-6 sm:p-8 border border-white/10 shadow-2xl space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
                    Open for Orders
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-bold text-white">{storeName}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Browse verified products, pay securely with card or mobile money, and get fast tracked delivery.
                  </p>
                </div>
                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                    <ShieldCheck className="w-4 h-4 shrink-0" /> Protected Checkout
                  </span>
                  <span>{currency} Pricing</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Featured Products Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
          <div>
            <div className="text-xs font-bold text-indigo-600 uppercase tracking-widest mb-1.5">
              Handpicked Selection
            </div>
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">Featured Products</h2>
          </div>
          <Link
            href={`/store/${slug}/products`}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-600 hover:text-indigo-700 transition-colors"
          >
            View all products <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {productsToShow.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 p-8">
            <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-800">No products published yet</h3>
            <p className="text-sm text-slate-500 mt-1">Check back soon for new arrivals!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {productsToShow.map((product) => (
              <ProductCard
                key={product._id.toHexString()}
                storeSlug={slug}
                currency={currency}
                product={{
                  _id: product._id.toHexString(),
                  name: product.name,
                  slug: product.slug,
                  brand: product.brand,
                  priceMin: product.priceMin,
                  featured: product.featured,
                  ratingAvg: product.ratingAvg,
                  ratingCount: product.ratingCount,
                  images: product.images.map((img) => ({ url: img.url, alt: img.alt })),
                  variants: product.variants.map((v) => ({
                    _id: v._id.toHexString(),
                    title: v.title,
                    price: v.price,
                    salePrice: v.salePrice,
                  })),
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* Categories Showcase (if categories exist) */}
      {categories.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <div className="text-xs font-bold text-indigo-600 uppercase tracking-widest mb-1.5">
              Explore Collections
            </div>
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">Shop by Category</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {categories.map((cat) => (
              <Link
                key={cat._id.toHexString()}
                href={`/store/${slug}/products?categoryId=${cat._id.toHexString()}`}
                className="group p-6 rounded-2xl bg-white border border-slate-100 hover:border-indigo-200 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <h3 className="font-bold text-slate-900 group-hover:text-indigo-600 transition-colors text-lg">
                    {cat.name}
                  </h3>
                  {cat.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{cat.description}</p>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-indigo-600">
                  Shop now &rarr;
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
