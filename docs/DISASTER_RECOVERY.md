# ZENZE Backup, Disaster Recovery & Production Deployment Runbook

## 1. Automated Backups
- **Engine**: SQLite native hot snapshot (`VACUUM INTO`), safe while WAL mode serves live reads and writes.
- **Storage Location**: `data/backups/` (private, `0700`, excluded from Git and never exposed under `/uploads/` or `dist/`).
- **Encryption**: Set `BACKUP_ENCRYPTION_KEY` (32-byte hex or strong passphrase ≥ 24 chars) to encrypt all snapshots at rest with **AES-256-GCM** (`.db.enc`).
- **Schedule & Retention**:
  - `BACKUP_INTERVAL_HOURS` (default `24`).
  - `BACKUP_RETENTION_COUNT` (default `10` verified snapshots).
- **Off-site Backup Recommendation**: For true disaster recovery against host disk loss, mirror `data/backups/` to encrypted external object storage (e.g., S3, GCS, or Cloudflare R2) using scheduled sync tooling provided by your host.

## 2. Verifying a Backup (Safe Staging Test)
1. Sign in to **Admin Dashboard → System Health**.
2. Locate the target snapshot under **Backups & Disaster Recovery**.
3. Click **Test Restore**. This verifies:
   - SHA-256 checksum matches the backup manifest.
   - AES-256-GCM decryption succeeds (if encrypted).
   - SQLite `PRAGMA integrity_check` returns `ok` in an isolated temporary directory (live database is untouched).
   - All core tables (`users`, `customers`, `categories`, `products`, `product_variants`, `orders`, `order_items`, `return_requests`, `admin_settings`) exist and report row counts.

## 3. Full Database Restoration Procedure
1. **Stop the application server** so no writes occur during replacement.
2. **Copy the current live database** to a safety folder (`data/zenkart.db.pre-restore`).
3. **Decrypt (if `.db.enc`)** using the exact `BACKUP_ENCRYPTION_KEY` that created the snapshot:
   - Format: `MAGIC(4 bytes = "ZBK1") | IV(12 bytes) | AUTH_TAG(16 bytes) | CIPHERTEXT`.
4. **Remove stale WAL/SHM files** (`data/zenkart.db-wal`, `data/zenkart.db-shm`).
5. **Move the restored file** into place at `data/zenkart.db` with `chmod 600`.
6. **Start the server** and check `GET /api/health/ready` returns `200 { "ready": true }`.
7. **Verify key records** in Admin Dashboard (products, orders, users).

## 4. Production Deployment Checklist
- [ ] Set `NODE_ENV=production`
- [ ] Set `APP_URL` to your canonical `https://` domain
- [ ] Set `ALLOWED_ORIGINS` (comma-separated approved origins)
- [ ] Set `SESSION_SECRET` (random 32+ chars)
- [ ] Set `ADMIN_EMAIL` and strong unique `ADMIN_PASSWORD`
- [ ] Set `BACKUP_ENCRYPTION_KEY` (strong random 32-byte hex or passphrase)
- [ ] Set `STRICT_ENV_VALIDATION=true` (optional strict boot guard)
- [ ] Set `ALERT_WEBHOOK_URL` (optional HTTPS webhook for critical alerts)
- [ ] Confirm `.gitignore` excludes `.env*`, `data/`, `uploads/`, `*.log`
- [ ] Run `npm run build` and `npm run lint`
- [ ] Confirm `GET /api/health` and `GET /api/health/ready` return `200`
- [ ] Run at least one backup + **Test Restore** in Admin → System Health
- [ ] Mirror `data/backups/` to encrypted off-site storage
- [ ] If scaling beyond **1 Node.js instance**, migrate SQLite to a managed relational DB (e.g., PostgreSQL) and switch rate limiting to a shared Redis store.
