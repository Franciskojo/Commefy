/**
 * Pure sanitisation helpers safe for both server and client.
 */

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Only allow strict #RRGGBB colours – prevents CSS injection via tenant branding. */
export function safeHexColor(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;
}

export function slugify(input: string, max = 80): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

/** Escape regex metacharacters for safe use of user input inside $regex. */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Escape text for HTML email templates. */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Validates a post-login redirect target. Only same-site relative paths are accepted;
 * protocol-relative (`//evil.com`), backslash tricks and absolute URLs are rejected.
 */
export function safeRedirectPath(target: unknown, fallback = "/"): string {
  if (typeof target !== "string" || target.length === 0 || target.length > 512) return fallback;
  if (!target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) return fallback;
  if (/[\r\n\t]/.test(target) || target.includes("\\")) return fallback;
  try {
    const u = new URL(target, "http://local.invalid");
    if (u.origin !== "http://local.invalid") return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}

/**
 * Validates an image URL. Allows relative paths starting with `/` (rejecting `//` and `\`)
 * or `https:` URLs (`http:` only for localhost/127.0.0.1). Rejects `javascript:`, `data:`, etc.
 */
export function safeImageUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (/[\r\n\t\\]/.test(trimmed)) return undefined;

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) return undefined;
    try {
      const u = new URL(trimmed, "http://local.invalid");
      if (u.origin !== "http://local.invalid") return undefined;
      return u.pathname + u.search + u.hash;
    } catch {
      return undefined;
    }
  }

  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:") return u.toString();
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) {
      return u.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Safely serializes JSON-LD data for embedding in a `<script type="application/ld+json">` tag,
 * escaping characters that could break out of the script context.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

const RESERVED_PLATFORM_PREFIXES = ["/admin", "/platform", "/auth", "/api", "/_next", "/store"];

/**
 * Validates a post-login redirect target scoped to a specific storefront path or subdomain root.
 */
export function safeStoreRedirectPath(
  target: unknown,
  storeSlug: string,
  fallback: string,
  basePath?: string,
): string {
  const clean = safeRedirectPath(target, fallback);
  if (basePath === "") {
    const isReservedPlatformPath = RESERVED_PLATFORM_PREFIXES.some(
      (prefix) => clean === prefix || clean.startsWith(`${prefix}/`) || clean.startsWith(`${prefix}?`),
    );
    return isReservedPlatformPath ? fallback : clean;
  }
  const storeRoot = basePath ?? `/store/${storeSlug}`;
  if (clean === storeRoot || clean.startsWith(`${storeRoot}/`) || clean.startsWith(`${storeRoot}?`)) {
    return clean;
  }
  return fallback;
}

/** Reserved subdomains / slugs that tenants may not claim. */
export const RESERVED_SLUGS = new Set([
  "www", "app", "api", "admin", "platform", "dashboard", "store", "stores", "mail", "email", "smtp",
  "static", "assets", "cdn", "media", "help", "support", "status", "docs", "blog", "billing", "auth",
  "login", "signup", "register", "account", "accounts", "secure", "security", "webhooks", "internal",
  "test", "staging", "dev", "root", "system", "_next",
]);
