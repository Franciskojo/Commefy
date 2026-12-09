import { NextResponse } from "next/server";
import { resolveStorefrontTenant } from "@/lib/tenant/resolve";
import { getCustomerCookieName, getSessionCookie, deleteSessionCookie } from "@/lib/auth/cookies";
import { invalidateSession } from "@/lib/auth/session";
import { FLASH_COOKIE_NAME } from "@/lib/flash";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const tenant = await resolveStorefrontTenant(slug);

  const cookieName = getCustomerCookieName(tenant._id);
  const token = await getSessionCookie(cookieName);

  if (token) {
    await invalidateSession(token);
    await deleteSessionCookie(cookieName);
  }

  const url = new URL(`/store/${slug}`, request.url);
  const res = NextResponse.redirect(url, { status: 303 });
  res.cookies.set({
    name: cookieName,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set({
    name: FLASH_COOKIE_NAME,
    value: JSON.stringify({
      icon: "success",
      title: "Signed Out",
      text: "You have signed out of your customer account.",
    }),
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 20,
  });
  return res;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const isPrefetch =
    request.headers.has("next-router-prefetch") ||
    request.headers.has("rsc") ||
    request.headers.get("purpose") === "prefetch" ||
    (request.headers.get("sec-purpose") || "").includes("prefetch");

  if (isPrefetch) {
    return new NextResponse(null, { status: 204 });
  }

  return POST(request, context);
}
