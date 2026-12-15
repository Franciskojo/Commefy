import "server-only";
import { headers } from "next/headers";
import {
  buildStorePublicUrl,
  extractPlatformApex,
  normalizeDomainHost,
  supportsSubdomainRouting,
} from "./urls";

/**
 * Reads the configured root domain directly from `process.env` without invoking `getEnv()`,
 * keeping static build / prerendering safe when DB or auth env vars are absent.
 */
function resolveRawRootDomain(): string {
  return (
    process.env.PLATFORM_ROOT_DOMAIN ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    "localhost:3000"
  );
}

/**
 * Determines the URL basePath (`""` on tenant subdomains/custom domains, or `"/store/<slug>"`
 * on root platform hosts, localhost, and `.vercel.app` previews) from an incoming Host header.
 */
export function getStorefrontBasePathFromHost(
  hostHeader: string | null | undefined,
  slug: string,
): string {
  const fallback = `/store/${slug}`;
  if (!hostHeader) return fallback;

  const hostNoPort = normalizeDomainHost(hostHeader);
  if (!hostNoPort) return fallback;

  const rawRoot = resolveRawRootDomain();
  const rootNoPort = normalizeDomainHost(rawRoot);
  const rootApex = extractPlatformApex(rawRoot);

  const isRootPlatformHost =
    hostNoPort === rootNoPort ||
    hostNoPort === rootApex ||
    hostNoPort === `www.${rootApex}` ||
    hostNoPort === "localhost" ||
    hostNoPort === "127.0.0.1" ||
    hostNoPort.endsWith(".vercel.app");

  return isRootPlatformHost ? fallback : "";
}

/**
 * Async helper for Server Components to compute the storefront basePath from `headers()`.
 */
export async function getStorefrontBasePath(slug: string): Promise<string> {
  const headerList = await headers();
  return getStorefrontBasePathFromHost(headerList.get("host"), slug);
}

/**
 * Builds the public storefront URL for links outside the storefront (Admin, Platform, Emails).
 */
export function getStorePublicUrl(
  slug: string,
  subPath = "",
  options?: { absolute?: boolean; customDomain?: string },
): string {
  return buildStorePublicUrl({
    slug,
    rootDomain: resolveRawRootDomain(),
    subPath,
    appOrigin: process.env.APP_URL,
    absolute: options?.absolute,
    customDomain: options?.customDomain,
  });
}

/**
 * Returns the canonical Commefy platform root URL (used on storefront footer CTA links back to Commefy).
 */
export function getPlatformRootUrl(): string {
  const rawRoot = resolveRawRootDomain();
  if (supportsSubdomainRouting(rawRoot)) {
    return `https://${extractPlatformApex(rawRoot)}`;
  }
  return (process.env.APP_URL || "").replace(/\/+$/, "") || "/";
}
