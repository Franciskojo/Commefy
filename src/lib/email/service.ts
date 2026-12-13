import "server-only";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { platformCollection } from "@/lib/db/collections";
import { sendSmtpMail } from "./smtp";

export interface SendEmailParams {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface EmailCtaButton {
  label: string;
  url: string;
}

export function wrapBrandedEmailHtml(
  subject: string,
  textBody: string,
  brandName = "Commefy",
  cta?: EmailCtaButton,
): string {
  const paragraphs = textBody
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;line-height:1.6;color:#334155;font-size:15px;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`,
    )
    .join("");

  const safeCtaUrl =
    cta && /^https?:\/\//i.test(cta.url.trim()) ? cta.url.trim() : null;

  const ctaBlock =
    cta && safeCtaUrl
      ? `<div style="margin:24px 0 20px;">
          <a href="${escapeHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#4f46e5;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:10px;">
            ${escapeHtml(cta.label)}
          </a>
          <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">
            Or copy and paste this link into your browser:<br/>
            <a href="${escapeHtml(safeCtaUrl)}" style="color:#4f46e5;text-decoration:underline;">${escapeHtml(safeCtaUrl)}</a>
          </p>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:560px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(15,23,42,0.04);">
    <div style="background:linear-gradient(135deg,#0f172a 0%,#312e81 100%);padding:24px 28px;">
      <span style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.02em;">${escapeHtml(brandName)}</span>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 18px;font-size:18px;font-weight:700;color:#0f172a;">${escapeHtml(subject)}</h2>
      ${paragraphs}
      ${ctaBlock}
    </div>
    <div style="padding:16px 28px;background:#f8fafc;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;text-align:center;">
      &copy; ${new Date().getFullYear()} ${escapeHtml(brandName)} &mdash; Sovereign Multi-Tenant Commerce
    </div>
  </div>
</body>
</html>`;
}

export async function sendEmail(params: SendEmailParams): Promise<{ success: boolean; id?: string }> {
  const env = getEnv();
  const fromName = env.SMTP_FROM_NAME || "Commefy";
  const htmlBody = params.html || wrapBrandedEmailHtml(params.subject, params.text, fromName);

  // 1. SMTP Provider (e.g. Gmail smtp.gmail.com:465)
  const useSmtp =
    !env.isTest &&
    (env.EMAIL_PROVIDER === "smtp" || Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS));

  if (useSmtp && env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    try {
      const fromEmail = env.SMTP_FROM_EMAIL || env.SMTP_USER;
      const { messageId } = await sendSmtpMail(
        {
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
          fromEmail,
          fromName,
        },
        {
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: htmlBody,
        },
      );

      logger.info("Transactional Email Dispatched via SMTP", {
        to: params.to,
        subject: params.subject,
        host: env.SMTP_HOST,
        messageId,
      });
      return { success: true, id: messageId };
    } catch (err) {
      logger.error("Failed to send email via SMTP", {
        to: params.to,
        host: env.SMTP_HOST,
        err: err instanceof Error ? err.message : String(err),
      });
      return { success: false };
    }
  }

  // 2. Resend REST Provider
  if (env.EMAIL_PROVIDER === "resend" && env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: htmlBody,
        }),
      });

      if (!res.ok) {
        const err = await res.text();
        logger.error("Resend API error", { status: res.status, err });
        return { success: false };
      }

      const data = await res.json();
      return { success: true, id: data.id };
    } catch (err) {
      logger.error("Failed to send email via Resend", { err });
      return { success: false };
    }
  }

  // 3. Fallback: log provider (development & automated tests)
  logger.info("Transactional Email Dispatched (log provider)", {
    to: params.to,
    subject: params.subject,
  });

  try {
    const col = await platformCollection("devEmails");
    await col.insertOne({
      _id: new (await import("mongodb")).ObjectId(),
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: htmlBody,
      createdAt: new Date(),
    });
  } catch (err) {
    logger.warn("Could not save to devEmails collection", { err });
  }

  return { success: true, id: `mock-${Date.now()}` };
}
