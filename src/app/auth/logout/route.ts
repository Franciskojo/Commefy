import { NextResponse } from "next/server";
import { getSessionCookie, deleteSessionCookie, USER_SESSION_COOKIE } from "@/lib/auth/cookies";
import { invalidateSession } from "@/lib/auth/session";
import { FLASH_COOKIE_NAME } from "@/lib/flash";

export async function POST(request: Request) {
  const token = await getSessionCookie(USER_SESSION_COOKIE);
  if (token) {
    await invalidateSession(token);
    await deleteSessionCookie(USER_SESSION_COOKIE);
  }

  const url = new URL("/auth/login", request.url);
  const res = NextResponse.redirect(url, { status: 303 });
  res.cookies.set({
    name: USER_SESSION_COOKIE,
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
      text: "You have been safely logged out.",
    }),
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 20,
  });
  return res;
}

export async function GET(request: Request) {
  // Never destroy sessions on Next.js router prefetches or browser speculative prefetches
  const isPrefetch =
    request.headers.has("next-router-prefetch") ||
    request.headers.has("rsc") ||
    request.headers.get("purpose") === "prefetch" ||
    (request.headers.get("sec-purpose") || "").includes("prefetch");

  if (isPrefetch) {
    return new NextResponse(null, { status: 204 });
  }

  return POST(request);
}
