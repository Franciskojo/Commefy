import "server-only";
import { cookies } from "next/headers";

export const FLASH_COOKIE_NAME = "sf_flash";

export interface FlashAlertPayload {
  icon: "success" | "error" | "warning" | "info";
  title: string;
  text?: string;
}

/**
 * Sets a short-lived readable flash cookie so SweetAlertProvider displays the alert
 * immediately after a server-side `redirect()` or POST redirect lands on the destination page.
 */
export async function setFlashAlert(payload: FlashAlertPayload): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.set({
      name: FLASH_COOKIE_NAME,
      value: JSON.stringify(payload),
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 20,
    });
  } catch {
    // ignore outside request context
  }
}
