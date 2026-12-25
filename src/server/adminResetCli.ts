import dotenv from 'dotenv';
import { db, initDatabase } from './db.ts';
import {
  hashEnvSecretFingerprint,
  hashPassword,
  normalizeEnvEmail,
  normalizeEnvSecret,
  revokeAllAdminSessions,
  setAuthorizedAdminEmail,
} from './auth.ts';

dotenv.config({ quiet: true });

function parseArg(flag: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag && args[i + 1]) return args[i + 1];
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return '';
}

function main(): void {
  const email = parseArg('--email').trim().toLowerCase();
  const password = parseArg('--password');
  const name = parseArg('--name').trim() || 'ZENZE Owner';

  if (!email || !email.includes('@') || !password || password.length < 12) {
    console.error(
      'Usage: npm run admin:reset -- --email <authorized-admin-email> --password <min-12-char-password> [--name "Owner Name"]'
    );
    process.exit(1);
  }

  const envAdminEmail = normalizeEnvEmail(process.env.ADMIN_EMAIL);
  if (envAdminEmail.includes('@') && email !== envAdminEmail) {
    console.error(
      `Error: ADMIN_EMAIL is set in environment. Only ${envAdminEmail} can be configured via admin:reset.`
    );
    process.exit(1);
  }

  initDatabase();
  revokeAllAdminSessions('admin_credentials_rotated');
  setAuthorizedAdminEmail(email);

  const conflict = db
    .prepare(`SELECT id, role FROM users WHERE LOWER(email) = ? AND role != 'admin' LIMIT 1`)
    .get(email) as { id: number; role: string } | undefined;

  if (conflict) {
    console.error(`Error: ${email} is already registered with role "${conflict.role}". Use a dedicated admin email.`);
    process.exit(1);
  }

  const passwordHash = hashPassword(password);
  const existingAdmin = db
    .prepare(`SELECT id FROM users WHERE LOWER(email) = ? AND role = 'admin' LIMIT 1`)
    .get(email) as { id: number } | undefined;

  if (existingAdmin) {
    db.prepare(
      `UPDATE users SET password_hash = ?, name = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?`
    ).run(passwordHash, name, existingAdmin.id);
    console.log(`Updated administrator password for ${email} (id=${existingAdmin.id}).`);
  } else {
    const anyAdmin = db
      .prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`)
      .get() as { id: number } | undefined;
    if (anyAdmin) {
      db.prepare(
        `UPDATE users SET email = ?, name = ?, password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?`
      ).run(email, name, passwordHash, anyAdmin.id);
      console.log(`Updated primary administrator account to ${email} (id=${anyAdmin.id}).`);
    } else {
      const info = db
        .prepare(
          `INSERT INTO users (email, name, phone, password_hash, role, is_active) VALUES (?, ?, '', ?, 'admin', 1)`
        )
        .run(email, name, passwordHash);
      console.log(`Created administrator account for ${email} (id=${Number(info.lastInsertRowid)}).`);
    }
  }

  const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
  if (envPass) {
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
      'admin_env_override_fingerprint',
      JSON.stringify({ fp: hashEnvSecretFingerprint(envPass), updatedAt: new Date().toISOString() })
    );
  }
}

main();
