import fs from 'node:fs';
import path from 'node:path';
import { logger } from './logger.ts';

export interface EnvVarDefinition {
  name: string;
  category: 'Core' | 'Security' | 'Backups' | 'Monitoring' | 'AI' | 'Email' | 'SMS/OTP' | 'WhatsApp';
  requiredInProd: boolean;
  isSecret: boolean;
  minLength?: number;
  note: string;
}

export interface EnvVarStatusItem {
  name: string;
  category: EnvVarDefinition['category'];
  requiredInProd: boolean;
  isSecret: boolean;
  configured: boolean;
  warning?: string;
  note: string;
}

export interface EnvValidationReport {
  nodeEnv: string;
  isProduction: boolean;
  strictMode: boolean;
  gitignoreProtectsEnv: boolean;
  ok: boolean;
  missingRequired: string[];
  warnings: string[];
  variables: EnvVarStatusItem[];
}

const ENV_REGISTRY: EnvVarDefinition[] = [
  {
    name: 'NODE_ENV',
    category: 'Core',
    requiredInProd: true,
    isSecret: false,
    note: 'Set to "production" when deploying.',
  },
  {
    name: 'APP_URL',
    category: 'Core',
    requiredInProd: true,
    isSecret: false,
    note: 'Canonical HTTPS origin used for CORS and links.',
  },
  {
    name: 'APP_TIMEZONE',
    category: 'Core',
    requiredInProd: false,
    isSecret: false,
    note: 'IANA timezone for 3-calendar-day return deadlines (default: Asia/Kolkata).',
  },
  {
    name: 'ALLOWED_ORIGINS',
    category: 'Security',
    requiredInProd: false,
    isSecret: false,
    note: 'Comma-separated allowlist of approved CORS origins.',
  },
  {
    name: 'SESSION_SECRET',
    category: 'Security',
    requiredInProd: true,
    isSecret: true,
    minLength: 32,
    note: 'Signs session and measurement tokens (min 32 chars in production).',
  },
  {
    name: 'ADMIN_EMAIL',
    category: 'Security',
    requiredInProd: true,
    isSecret: false,
    note: 'Primary administrator account email.',
  },
  {
    name: 'ADMIN_PASSWORD',
    category: 'Security',
    requiredInProd: true,
    isSecret: true,
    minLength: 12,
    note: 'Primary administrator password (use strong unique password).',
  },
  {
    name: 'BACKUP_ENCRYPTION_KEY',
    category: 'Backups',
    requiredInProd: false,
    isSecret: true,
    minLength: 24,
    note: 'Enables AES-256-GCM encryption for SQLite backups at rest.',
  },
  {
    name: 'MFA_ENCRYPTION_KEY',
    category: 'Security',
    requiredInProd: false,
    isSecret: true,
    minLength: 24,
    note: 'Optional dedicated key for encrypting Admin TOTP MFA secrets (defaults to SESSION_SECRET).',
  },
  {
    name: 'ADMIN_SESSION_TTL_HOURS',
    category: 'Security',
    requiredInProd: false,
    isSecret: false,
    note: 'Admin session expiry window in hours (default: 12 hours, range 1–72).',
  },
  {
    name: 'VIDEO_UPLOAD_MAX_MB',
    category: 'Core',
    requiredInProd: false,
    isSecret: false,
    note: 'Maximum video upload size in MB for Admin Video Management (default: 50, range 5–200).',
  },
  {
    name: 'BACKUP_INTERVAL_HOURS',
    category: 'Backups',
    requiredInProd: false,
    isSecret: false,
    note: 'Automated backup cadence (default: 24 hours).',
  },
  {
    name: 'BACKUP_RETENTION_COUNT',
    category: 'Backups',
    requiredInProd: false,
    isSecret: false,
    note: 'Number of verified backup versions to keep (default: 10).',
  },
  {
    name: 'LOG_LEVEL',
    category: 'Monitoring',
    requiredInProd: false,
    isSecret: false,
    note: 'Structured log severity threshold (DEBUG, INFO, WARN, ERROR).',
  },
  {
    name: 'LOG_RETENTION_DAYS',
    category: 'Monitoring',
    requiredInProd: false,
    isSecret: false,
    note: 'Days to retain rotated log files (default: 14).',
  },
  {
    name: 'ALERT_WEBHOOK_URL',
    category: 'Monitoring',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional HTTPS webhook URL for downtime/failure alert delivery.',
  },
  {
    name: 'GEMINI_API_KEY',
    category: 'AI',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional server-side key for Admin AI Assistant features.',
  },
  {
    name: 'RESEND_API_KEY',
    category: 'Email',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional email delivery key for order notifications.',
  },
  {
    name: 'RESEND_FROM_EMAIL',
    category: 'Email',
    requiredInProd: false,
    isSecret: false,
    note: 'Verified sender address for transactional email.',
  },
  {
    name: 'ORDER_NOTIFICATION_EMAIL',
    category: 'Email',
    requiredInProd: false,
    isSecret: false,
    note: 'Destination email for new order alerts.',
  },
  {
    name: 'TWILIO_ACCOUNT_SID',
    category: 'SMS/OTP',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional Twilio account SID for SMS OTP.',
  },
  {
    name: 'TWILIO_AUTH_TOKEN',
    category: 'SMS/OTP',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional Twilio auth token for SMS OTP.',
  },
  {
    name: 'MSG91_AUTH_KEY',
    category: 'SMS/OTP',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional MSG91 auth key for SMS OTP.',
  },
  {
    name: 'FAST2SMS_API_KEY',
    category: 'SMS/OTP',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional Fast2SMS key for SMS OTP.',
  },
  {
    name: 'WHATSAPP_ACCESS_TOKEN',
    category: 'WhatsApp',
    requiredInProd: false,
    isSecret: true,
    note: 'Optional WhatsApp Cloud API access token.',
  },
  {
    name: 'WHATSAPP_PHONE_NUMBER_ID',
    category: 'WhatsApp',
    requiredInProd: false,
    isSecret: false,
    note: 'Optional WhatsApp Cloud API sender phone ID.',
  },
];

function checkGitignoreProtectsEnv(): boolean {
  try {
    const gitignorePath = path.resolve(process.cwd(), '.gitignore');
    if (!fs.existsSync(gitignorePath)) return false;
    const content = fs.readFileSync(gitignorePath, 'utf8');
    return /^\.env\*?$/m.test(content);
  } catch {
    return false;
  }
}

export function getEnvValidationReport(): EnvValidationReport {
  const nodeEnv = String(process.env.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';
  const strictMode = String(process.env.STRICT_ENV_VALIDATION || '').trim().toLowerCase() === 'true';
  const gitignoreProtectsEnv = checkGitignoreProtectsEnv();

  const missingRequired: string[] = [];
  const warnings: string[] = [];
  const variables: EnvVarStatusItem[] = [];

  for (const def of ENV_REGISTRY) {
    const val = String(process.env[def.name] || '').trim();
    const configured = val.length > 0;
    let warning: string | undefined;

    if (!configured && def.requiredInProd) {
      if (isProduction) {
        missingRequired.push(def.name);
        warning = 'Required in production but not configured.';
      } else {
        warning = 'Not configured (recommended before production deployment).';
      }
    } else if (configured && def.minLength && val.length < def.minLength) {
      warning = `Configured value is shorter than recommended minimum (${def.minLength} chars).`;
    } else if (def.name === 'APP_URL' && configured && isProduction && !val.startsWith('https://')) {
      warning = 'APP_URL should use HTTPS in production.';
    } else if (def.name === 'ALERT_WEBHOOK_URL' && configured && !val.startsWith('https://')) {
      warning = 'ALERT_WEBHOOK_URL must use HTTPS.';
    } else if (def.name === 'BACKUP_ENCRYPTION_KEY' && !configured) {
      warning = 'Backups stored without encryption at rest until set.';
    }

    if (warning) {
      warnings.push(`${def.name}: ${warning}`);
    }

    variables.push({
      name: def.name,
      category: def.category,
      requiredInProd: def.requiredInProd,
      isSecret: def.isSecret,
      configured,
      ...(warning ? { warning } : {}),
      note: def.note,
    });
  }

  if (!gitignoreProtectsEnv) {
    warnings.push('.gitignore does not explicitly exclude .env files.');
  }

  return {
    nodeEnv,
    isProduction,
    strictMode,
    gitignoreProtectsEnv,
    ok: missingRequired.length === 0 && gitignoreProtectsEnv,
    missingRequired,
    warnings,
    variables,
  };
}

export function validateEnvironmentOnStartup(): EnvValidationReport {
  const report = getEnvValidationReport();

  if (report.missingRequired.length > 0) {
    logger.warn(
      'env_validation_missing',
      `Missing production environment variables: ${report.missingRequired.join(', ')}`,
      { meta: { missingCount: report.missingRequired.length, nodeEnv: report.nodeEnv } }
    );
  } else {
    logger.info('env_validation_ok', 'Environment variable validation completed.', {
      meta: { nodeEnv: report.nodeEnv, warningCount: report.warnings.length },
    });
  }

  if (!report.gitignoreProtectsEnv) {
    logger.security('WARN', 'env_gitignore_warning', '.gitignore does not exclude .env files.');
  }

  if (report.strictMode && report.missingRequired.length > 0) {
    throw new Error(
      `STRICT_ENV_VALIDATION enabled — missing required environment variables: ${report.missingRequired.join(', ')}`
    );
  }

  return report;
}
