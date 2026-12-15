/**
 * Pure storefront URL helpers safe for both client components and server code.
 */

export function normalizeDomainHost(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  return cleaned.split(":")[0] || "";
}

/**
 * Extracts the apex hostname from a configured root domain (e.g. "www.commefy.store" -> "commefy.store").
 */
export function extractPlatformApex(rootDomain: string): string {
  return normalizeDomainHost(rootDomain).replace(/^www\./, "");
}

/**
 * Returns true when the configured platform root domain supports wildcard `<slug>.<apex>` subdomains.
 * Localhost, IPv4 addresses, single-label hosts, and `.vercel.app` preview hosts fall back to `/store/<slug>`.
 */
export function supportsSubdomainRouting(rootDomain: string): boolean {
  const apex = extractPlatformApex(rootDomain);
  if (!apex || !apex.includes(".")) return false;
  if (apex === "localhost" || apex === "127.0.0.1") return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(apex)) return false;
  if (apex.endsWith(".vercel.app")) return false;
  return true;
}

/**
 * Joins a resolved storefront basePath (`""` on subdomain/custom domain or `"/store/<slug>"` fallback)
 * with a relative storefront subpath (`""`, `"/products"`, `"/products?sort=newest"`, etc.).
 */
export function storeHref(basePath: string, subPath = ""): string {
  const cleanBase = basePath.replace(/\/+$/, "");
  if (!subPath || subPath === "/") {
    return cleanBase || "/";
  }
  const normalizedSub = subPath.startsWith("/") ? subPath : `/${subPath}`;
  return cleanBase ? `${cleanBase}${normalizedSub}` : normalizedSub;
}

/**
 * Builds the canonical public URL for a tenant storefront (subdomain in production when configured,
 * verified custom domain if provided, or `/store/<slug>` fallback on localhost / vercel.app).
 */
export function buildStorePublicUrl(params: {
  slug: string;
  rootDomain: string;
  subPath?: string;
  appOrigin?: string;
  absolute?: boolean;
  customDomain?: string;
}): string {
  const cleanSlug = params.slug.toLowerCase().trim();
  let cleanSub = params.subPath || "";
  if (cleanSub === "/") {
    cleanSub = "";
  } else if (cleanSub && !cleanSub.startsWith("/")) {
    cleanSub = `/${cleanSub}`;
  }

  if (params.customDomain) {
    const cleanCustom = normalizeDomainHost(params.customDomain);
    if (cleanCustom) {
      return `https://${cleanCustom}${cleanSub}`;
    }
  }

  if (supportsSubdomainRouting(params.rootDomain)) {
    const apex = extractPlatformApex(params.rootDomain);
    return `https://${cleanSlug}.${apex}${cleanSub}`;
  }

  const relativePath = `/store/${cleanSlug}${cleanSub}`;
  if (params.absolute && params.appOrigin) {
    return `${params.appOrigin.replace(/\/+$/, "")}${relativePath}`;
  }
  return relativePath;
}
