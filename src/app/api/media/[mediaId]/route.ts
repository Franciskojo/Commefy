import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { rawTenantCollection } from "@/lib/db/collections";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ mediaId: string }> },
) {
  const { mediaId } = await params;
  if (!ObjectId.isValid(mediaId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const mediaCol = await rawTenantCollection("media");
  const media = await mediaCol.findOne({
    _id: new ObjectId(mediaId),
    status: { $ne: "deleted" },
  });

  if (!media || !media.url) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!ALLOWED_IMAGE_MIMES.has(media.mime)) {
    return NextResponse.json({ error: "Unsupported media type" }, { status: 415 });
  }

  if (media.url.startsWith("https://")) {
    return NextResponse.redirect(media.url, 302);
  }

  if (media.url.startsWith("data:")) {
    const commaIdx = media.url.indexOf(",");
    if (commaIdx === -1) {
      return NextResponse.json({ error: "Invalid media data" }, { status: 404 });
    }
    const base64Payload = media.url.slice(commaIdx + 1);
    const buffer = Buffer.from(base64Payload, "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": media.mime,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
