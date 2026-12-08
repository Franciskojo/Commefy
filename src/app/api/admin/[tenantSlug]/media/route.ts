import { NextRequest, NextResponse } from "next/server";
import { platformCollection } from "@/lib/db/collections";
import { requireTenantStaff } from "@/lib/auth/context";
import { uploadImage } from "@/lib/storage/service";
import { Errors, toPublicError } from "@/lib/errors";
import { guardRequest } from "@/lib/security/api-guard";

const MAX_FILES = 5;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    await guardRequest(req, "media-upload", 20, 60);

    const { tenantSlug } = await params;
    const tenantsCol = await platformCollection("tenants");
    const tenant = await tenantsCol.findOne({ slug: tenantSlug.toLowerCase() });
    if (!tenant) throw Errors.notFound("Store not found");

    const staff = await requireTenantStaff(tenant._id, "product:create");

    const formData = await req.formData();
    const files = formData.getAll("file") as File[];

    if (!files || files.length === 0) {
      throw Errors.validation("No file provided");
    }
    if (files.length > MAX_FILES) {
      throw Errors.validation(`Maximum ${MAX_FILES} files per upload`);
    }

    const results: { url: string; mediaId: string; mime: string }[] = [];

    for (const file of files) {
      if (!(file instanceof File)) {
        throw Errors.validation("Invalid file entry");
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const media = await uploadImage({
        tenantId: tenant._id,
        actorUserId: staff.user._id,
        buffer,
        clientMime: file.type,
      });

      results.push({
        url: media.url,
        mediaId: media._id.toHexString(),
        mime: media.mime,
      });
    }

    return NextResponse.json({ success: true, files: results }, { status: 201 });
  } catch (err) {
    const pub = toPublicError(err);
    return NextResponse.json({ error: pub.body }, { status: pub.status });
  }
}
