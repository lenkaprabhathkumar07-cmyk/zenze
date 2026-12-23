# ZENZE – Backup, Recovery & Incident Response Guide

This guide covers automated backups, safe recovery verification, and step-by-step actions if a security incident is detected on the ZENZE platform.

---

## 1. Automated Backups & Verification

- **Engine**: Native SQLite hot snapshots (`VACUUM INTO`) stored privately in `data/backups/` (outside `/uploads`, directory mode `0700`, files mode `0600`).
- **Schedule**: Automatic snapshot every `BACKUP_INTERVAL_HOURS` (default: 24 hours). Manual snapshots can be triggered anytime from **Admin Dashboard → System Health → Run Backup Now**.
- **Encryption**: Set `BACKUP_ENCRYPTION_KEY` (at least 32 random characters) in your hosting environment to enable **AES-256-GCM** encryption at rest for every snapshot.
- **Integrity Verification**: Every snapshot stores a SHA-256 checksum. Clicking **Test Restore** (or running the restore verification routine) decrypts/copies the snapshot into an isolated temporary folder, verifies the SHA-256 checksum, runs `PRAGMA integrity_check`, and confirms core tables (`users`, `products`, `orders`, `order_items`, `return_requests`, etc.) are present — without touching the live database.
- **Offsite Storage Recommendation**: Periodically copy encrypted backups from `data/backups/` to an external private bucket (e.g., Cloud Storage or S3 with versioning and restricted IAM) so recovery survives full server loss.

### Restoring from a Verified Snapshot
1. Stop the application server before touching the live database file.
2. Preserve a copy of the current `data/zenkart.db` (and `-wal` / `-shm` files) to `data/incident-backup-<timestamp>/` for forensic review.
3. If the chosen backup is encrypted (`.enc`), decrypt it using your `BACKUP_ENCRYPTION_KEY` into a temporary file.
4. Run `PRAGMA integrity_check` on the restored file and verify row counts for `users`, `orders`, `order_items`, and `products`.
5. Replace `data/zenkart.db` (removing stale `-wal` and `-shm` files), set file permissions to `0600` (`chmod 600 data/zenkart.db`), and directory permissions to `0700` (`chmod 700 data`).
6. Restart the server and verify Admin Dashboard → System Health shows `Database: OK` and all recent orders are intact.

---

## 2. Security Incident Response Playbook (7 Steps)

### A. Compromised Admin Account
1. Immediately revoke all active admin sessions via **Admin Dashboard → System Health → Revoke All Other Sessions** (or rotate `SESSION_SECRET` and restart the server).
2. Change the admin password to a new unique password (minimum 12 characters with uppercase, lowercase, number, and symbol).
3. Enable or reset Admin Multi-Factor Authentication (TOTP authenticator app) and store the 8 new recovery codes offline.
4. Review **Security Events** and **Centralized Logs** for unknown IP addresses, failed logins, or unauthorized product/order/settings edits.
5. Verify no rogue admin accounts exist in `users WHERE role = 'admin'`.
6. Check `admin_security_events` for suspicious file uploads or password/email changes.
7. Document timeline, actions taken, and affected records.

### B. Exposed API Keys or Secrets
1. Immediately revoke/rotate the leaked key at the provider dashboard (SMS gateway, alert webhook, email service, etc.).
2. Generate a new strong secret for `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, or `BACKUP_ENCRYPTION_KEY` as applicable.
3. Update environment variables in your hosting platform (never commit `.env` to Git).
4. Restart the server so all services load the rotated secrets.
5. Note: Rotating `SESSION_SECRET` invalidates all existing customer and admin sessions cleanly; rotating `MFA_ENCRYPTION_KEY` requires admins to re-enroll MFA.
6. Audit provider billing and access logs for unauthorized usage during the exposure window.
7. Review Git history and CI logs to ensure the secret is not cached in build artifacts.

### C. Unauthorized Database Access
1. Confirm filesystem permissions on the host (`data/` = `0700`, `data/zenkart.db*` = `0600`, owned solely by the app runtime user).
2. Inspect `data/backups/` and verify no unexpected copies or exports exist inside public directories (like `/uploads` or `dist/`).
3. Revoke all active sessions by rotating `SESSION_SECRET` and restarting the service.
4. Preserve the current logs and database snapshot for forensic analysis.
5. Compare current `users`, `orders`, and `admin_mfa` rows against the latest verified backup.
6. Patch the entry point identified in access logs before bringing the site back to full traffic.
7. Notify affected stakeholders per applicable privacy obligations.

### D. Suspicious Order Activity or Abuse
1. Inspect recent orders and **Security Events** (`order_spike_detected`, `suspicious_request`, `customer_login_failure_spike`).
2. Check for repeated COD orders from identical IP/phone/address patterns or abnormal quantities.
3. Temporarily hold suspicious orders from dispatch while Customer Care verifies by phone.
4. Enable stricter edge WAF/bot rate-limiting rules at your hosting/CDN layer (e.g., Cloudflare Turnstile or WAF rules).
5. Preserve order records and IP logs for investigation rather than deleting historical records.
6. Review pricing/delivery totals on flagged orders to confirm server-side calculation matched.
7. Update rate-limit thresholds or fraud rules as needed.

### E. Suspected Customer Data Exposure
1. Contain the exposure immediately (patch vulnerable route or take affected feature offline).
2. Preserve server access logs, `admin_security_events`, and database snapshots with timestamps.
3. Determine which data fields and customer accounts were accessed (names, phone numbers, addresses, orders).
4. Rotate `SESSION_SECRET` and advise affected customers if password resets are warranted.
5. Do not delete audit evidence.
6. Prepare clear, honest customer communication describing what occurred and recommended precautions.
7. Meet any applicable legal/regulatory notification deadlines.

### F. Compromised Server or Container
1. Isolate the instance from public traffic (via hosting firewall or load balancer).
2. Snapshot disk and logs for investigation; do not overwrite the compromised environment in place.
3. Provision a clean runtime instance from a trusted source commit and freshly installed dependencies.
4. Rotate **all** secrets (`SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`, `ADMIN_PASSWORD`, third-party API keys).
5. Restore only the verified SQLite backup and validated image assets after scanning for unexpected executable files.
6. Re-enable Admin MFA and review all admin accounts and active sessions.
7. Monitor traffic, 4xx/5xx rates, and `admin_security_events` closely for 72 hours after recovery.

### G. Ongoing Preventive Cadence
- Review **System Health → Security & Access Protection** weekly.
- Run a **Test Restore** on the latest backup monthly.
- Keep dependencies updated and commit a `package-lock.json` so automated vulnerability scanning (`npm audit`) can run cleanly in CI.
- Place production behind a managed TLS/WAF/DDoS proxy (e.g., Cloudflare or Cloud Armor) since application-level rate limiting alone cannot absorb volumetric network floods.
