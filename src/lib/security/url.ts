import "server-only";
import { getEnv } from "@/lib/env";
import { platformCollection } from "@/lib/db/collections";
import { classifyHost } from "@/lib/tenant/resolve";

/**
 * Returns the canonical trusted application origin from server configuration.
 * Never trusts client-controllable `Host` or `x-forwarded-proto` headers.
 */
export function getTrustedAppOrigin(): string {
  return getEnv().APP_URL.replace(/\/$/, "");
}

/**
 * Resolves a trusted storefront origin from an incoming Host header, validating it against
 * known platform domains, subdomains, or verified custom domains. Falls back to `APP_URL`.
 */
export async function getTrustedStoreOrigin(hostHeader?: string | null): Promise<string> {
  if (!hostHeader) return getTrustedAppOrigin();
  const cleanHost = hostHeader.trim().toLowerCase();
  if (!cleanHost || /[\r\n\t/\\@]/.test(cleanHost)) {
    return getTrustedAppOrigin();
  }

  const classification = classifyHost(cleanHost);
  const isLocal = classification.host.startsWith("localhost") || classification.host.startsWith("127.0.0.1");
  const proto = isLocal ? "http" : "https";

  if (classification.type === "platform" || classification.type === "subdomain") {
    return `${proto}://${classification.host}`;
  }

  if (classification.type === "custom_domain") {
    const customDomainsCol = await platformCollection("customDomains");
    const verified = await customDomainsCol.findOne({
      hostname: classification.host,
      status: "verified",
    });
    if (verified) {
      return `https://${verified.hostname}`;
    }
  }

  return getTrustedAppOrigin();
}
