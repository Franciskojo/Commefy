import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const timestamp = new Date().toISOString();

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    const latencyMs = Date.now() - startedAt;

    return NextResponse.json(
      {
        status: "ok",
        service: "commefy",
        timestamp,
        uptimeSeconds: Math.floor(process.uptime()),
        checks: {
          database: {
            status: "up",
            latencyMs,
          },
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (err) {
    logger.error("Health check failed", {
      err: err instanceof Error ? err.message : String(err),
    });

    return NextResponse.json(
      {
        status: "degraded",
        service: "commefy",
        timestamp,
        checks: {
          database: {
            status: "down",
          },
        },
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
