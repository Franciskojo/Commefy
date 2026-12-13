# Commefy Disaster Recovery & Operations Runbook

This guide documents how to monitor, back up, restore, and recover **Commefy** in production.

---

## 1. Health & Uptime Monitoring

- **Readiness Endpoint:** `GET /api/health` (`src/app/api/health/route.ts`)
- **Behavior:** Runs a live MongoDB `{ ping: 1 }` command and returns:
  - `200 OK` (`{ status: "ok", checks: { database: { status: "up", latencyMs } } }`)
  - `503 Service Unavailable` (`{ status: "degraded", checks: { database: { status: "down" } } }`) — raw DB credentials/errors are logged server-side and never returned in the HTTP body.
- **Recommended Monitor:** Point an external uptime monitor (BetterStack, UptimeRobot, Checkly, or Pingdom) at `https://<your-domain>/api/health` every 1–5 minutes.

---

## 2. Automated Reservation Recovery Cron (`/api/cron/jobs`)

- **Purpose:** Releases stock held by `pending_payment` orders whose checkout reservation TTL has expired.
- **Schedule:** Configured in `vercel.json` at `0 2 * * *` (daily at 02:00 UTC, compatible with Vercel Hobby & Pro plans).
- **Tightening Schedule (Pro / External Cron):**
  - On Vercel Pro, update `vercel.json` to `"*/10 * * * *"` if tighter inventory release is desired.
  - Alternatively, trigger `GET https://<your-domain>/api/cron/jobs` from GitHub Actions or an external cron scheduler with header:
    `Authorization: Bearer <CRON_SECRET>`
- **Audit Trail:** Each batch release writes a `cron.reservations_released` event to `auditLogs`.

---

## 3. Portable EJSON Database Backups & Restores

### Creating a Snapshot Backup

```bash
npm run db:backup
# Or specify a target folder:
npm run db:backup -- --out D:\commefy-backups\2026-12-13
```

What this produces:
- Compressed Canonical Extended JSON (`<collection>.ejson.gz`) preserving `ObjectId`, `Date`, `Binary`, and numeric types losslessly.
- `manifest.json` storing schema version, timestamp, document counts, active `DATA_ENCRYPTION_KEY_ID` (non-secret identifier only), and per-file SHA-256 checksums.
- Default folder `/backups` is gitignored so snapshots are never pushed to source control.

### Verifying & Restoring a Backup

1. **Always verify checksums first (dry run — zero DB writes):**
   ```bash
   npm run db:restore -- backups/commefy-backup-2026-12-13T02-00-00 --dry-run
   ```
2. **Idempotent Upsert Restore** (merges documents cleanly by `_id` without wiping newer unrelated rows):
   ```bash
   npm run db:restore -- backups/commefy-backup-2026-12-13T02-00-00 --confirm
   ```
3. **Clean Point-in-Snapshot Restore** (clears existing rows in backed-up collections first, then restores and rebuilds indexes):
   ```bash
   npm run db:restore -- backups/commefy-backup-2026-12-13T02-00-00 --confirm --drop
   ```

> **Atlas Tier Note:** For zero-RPO/minute-level **Point-in-Time Recovery (PITR)** on MongoDB Atlas, upgrade the Atlas cluster to **M10+** and enable Continuous Cloud Backups alongside scheduled `npm run db:backup` off-site exports.

---

## 4. Encryption Key Escrow & Zero-Downtime Rotation

Merchant payment credentials (`secretKeyEnc`, `webhookSecretEnc`) and admin MFA secrets (`secretEnc`) are encrypted with **AES-256-GCM** using `DATA_ENCRYPTION_KEY` (`kid = DATA_ENCRYPTION_KEY_ID`).

### Critical Escrow Rule
Store an encrypted offline copy of your production `.env` variables — especially:
- `DATA_ENCRYPTION_KEY` & `DATA_ENCRYPTION_KEY_ID`
- `AUTH_SECRET`
- `MONGODB_URI`
- `CRON_SECRET`

**If `DATA_ENCRYPTION_KEY` is lost permanently**, existing encrypted payment keys and TOTP secrets cannot be decrypted; merchants will need to re-save their Paystack/Stripe keys and re-enroll MFA.

### Rotating `DATA_ENCRYPTION_KEY` Without Downtime
1. Keep the old key in `DATA_ENCRYPTION_PREVIOUS_KEYS`:
   ```env
   DATA_ENCRYPTION_KEY_ID=k2
   DATA_ENCRYPTION_KEY=<new-base64-32-byte-key>
   DATA_ENCRYPTION_PREVIOUS_KEYS=k1:<old-base64-32-byte-key>
   ```
2. Deploy so existing `k1` ciphertexts remain readable while new secrets encrypt under `k2`.
3. Re-save tenant payment credentials / re-encrypt secrets over time before retiring `k1`.

---

## 5. Application & Account Recovery Procedures

- **Archived Products:** Restorable in 1 click from `/admin/<tenantSlug>/products` using the **Restore** button (`restoreProduct` enforces SaaS plan limits and logs `product.restored`).
- **Admin / Customer Password Loss:** Self-service recovery via `/auth/forgot-password` and `/store/<slug>/account/forgot-password`.
- **MFA Device Loss:** Use any single-use recovery code generated during MFA enrollment.
- **Platform Super-Admin Lockout Recovery:** Reset password via `/auth/forgot-password`, or run `npm run db:init` (idempotent bootstrap).
- **Deployment Rollback (Vercel):** Promote the previous healthy production deployment directly in the **Vercel Dashboard → Deployments → Instant Rollback**.
- **Cloudinary Media Resilience:** Enable **Cloudinary Auto-Backup** to an external S3/GCS bucket in your Cloudinary Console for offsite asset redundancy.
