import { NextRequest, NextResponse } from "next/server";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { listPaystackBanks, type PaystackCountry } from "@/lib/payments/paystack";
import { getEnv } from "@/lib/env";
import { Errors, toPublicError } from "@/lib/errors";

const VALID_COUNTRIES: readonly PaystackCountry[] = ["ghana", "nigeria", "kenya", "south africa"];

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    const { tenantSlug } = await params;
    const tenantsCol = await platformCollection("tenants");
    const tenant = await tenantsCol.findOne({ slug: tenantSlug.toLowerCase() });
    if (!tenant) throw Errors.notFound("Store not found");

    await requireTenantStaff(tenant._id, "payment_keys:manage");

    const requested = (req.nextUrl.searchParams.get("country") || "ghana").toLowerCase() as PaystackCountry;
    const country: PaystackCountry = VALID_COUNTRIES.includes(requested) ? requested : "ghana";

    const env = getEnv();
    const banks = await listPaystackBanks(env.PAYSTACK_SECRET_KEY, country);

    return NextResponse.json({ success: true, country, banks });
  } catch (err) {
    const pub = toPublicError(err);
    return NextResponse.json({ error: pub.body }, { status: pub.status });
  }
}
