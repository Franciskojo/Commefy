import { NextRequest, NextResponse } from "next/server";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { resolvePaystackBankAccount } from "@/lib/payments/paystack";
import { getEnv } from "@/lib/env";
import { Errors, toPublicError } from "@/lib/errors";
import { guardRequest } from "@/lib/security/api-guard";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    await guardRequest(req, "paystack-resolve-bank", 30, 60);

    const { tenantSlug } = await params;
    const tenantsCol = await platformCollection("tenants");
    const tenant = await tenantsCol.findOne({ slug: tenantSlug.toLowerCase() });
    if (!tenant) throw Errors.notFound("Store not found");

    await requireTenantStaff(tenant._id, "payment_keys:manage");

    const env = getEnv();
    if (!env.PAYSTACK_SECRET_KEY) {
      throw Errors.payment(
        "Platform PAYSTACK_SECRET_KEY is not configured yet. Add it in .env.local or use Own Paystack API Keys.",
      );
    }

    const body = await req.json();
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber : "";
    const bankCode = typeof body.bankCode === "string" ? body.bankCode : "";

    const resolved = await resolvePaystackBankAccount(
      env.PAYSTACK_SECRET_KEY,
      accountNumber,
      bankCode,
    );

    return NextResponse.json({
      success: true,
      accountName: resolved.accountName,
      accountNumber: resolved.accountNumber,
    });
  } catch (err) {
    const pub = toPublicError(err);
    return NextResponse.json({ error: pub.body }, { status: pub.status });
  }
}
