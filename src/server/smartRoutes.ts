import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { db, UPLOAD_ROOT } from './db.ts';
import { optionalAuth, requireAdmin, type AuthenticatedRequest } from './auth.ts';
import { hydrateProduct, slugify } from './catalog.ts';
import { normalizePublicIp } from './ipUtils.ts';
import {
  calculateCustomerPriceBreakdown,
  calculateReturnRefundBreakdown,
  computeProductCostSummary,
  getReturnPolicyConfig,
  getTaxRegistrationConfig,
  saveReturnPolicyConfig,
} from './pricing.ts';
import {
  generateUniqueProductCode,
  logBusinessAudit,
  resolveOrCreateSupplierForProduct,
  updateParcelStatus,
} from './business.ts';
import {
  evaluateOrderReferralReward,
  isManualOrderStatus,
  listOrderStatusHistory,
  setManualOrderStatus,
} from './featureService.ts';
import {
  buildStudioViewsFromPhotos,
  computeDraftCompleteness,
  createEmptyAiProductDraft,
  evaluateSmartPricing,
  GeminiConfigError,
  generateAiChallengesBatch,
  getGeminiModelOverview,
  runAdminAssistantTurn,
  streamAdminAssistantTurn,
  verifyTaskProofWithAi,
} from './ai.ts';
import {
  buildDeterministicReferralCode,
  computeGameAbandonmentAnalytics,
  fisherYatesShuffle,
  getDefaultDifficultyAndTiming,
  getOrCreateChallengeInstance,
  getReferralProgressForSession,
  hashSignal,
  normalizeCoreChallengeType,
  refreshPublicConfigForInstance,
  replaySlidingPuzzleMoves,
  selectSixFromNineTasks,
} from './gameEngine.ts';
import { resolveDepartmentGender } from '../shared/gender.ts';
import type {
  AdminTaskSubmissionRecord,
  AiAdminSessionState,
  AiChatMessage,
  AiPendingOrderAction,
  AiProductDraft,
  Category,
  ChallengeDifficulty,
  ChallengeHubChallengeItem,
  ChallengeHubData,
  ChallengeHubSessionSummary,
  CoreChallengeType,
  CustomerProductTaskItem,
  CustomerProductTaskSession,
  ProductType,
  TaskGameConfig,
  TaskGameRecord,
  TaskGameType,
  TaskSubmissionStatus,
} from '../shared/types.ts';

function isSafeLocalImage(url: string): boolean {
  const clean = String(url || '').trim();
  if (clean.includes('..')) return false;
  return (
    clean.startsWith('/uploads/') ||
    clean.startsWith('/src/assets/') ||
    clean.startsWith('/challenge-art/') ||
    clean.startsWith('/demo-products/')
  );
}

function parseSqlTimestampMs(ts: unknown): number | null {
  if (!ts) return null;
  const raw = String(ts).trim();
  if (!raw) return null;
  const normalized = raw.includes('T') ? (raw.endsWith('Z') ? raw : `${raw}Z`) : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

function computeElapsedSec(startedAt: unknown): number {
  const ms = parseSqlTimestampMs(startedAt);
  if (!ms) return 0;
  return Math.max(0, Math.round((Date.now() - ms) / 1000));
}

export function bindGuestTaskSessionToUser(sessionKey: string | undefined, userId: number): void {
  const cleanKey = String(sessionKey || '').trim();
  if (!cleanKey || !Number.isFinite(userId) || userId <= 0) return;

  const guestSessions = db
    .prepare(`SELECT * FROM customer_task_sessions WHERE session_key = ? AND (user_id IS NULL OR user_id = ?)`)
    .all(cleanKey, userId) as Array<Record<string, unknown>>;

  for (const gs of guestSessions) {
    const productId = Number(gs.product_id);
    const existingUserSess = db
      .prepare(
        `SELECT * FROM customer_task_sessions
         WHERE user_id = ? AND product_id = ? AND session_key != ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(userId, productId, cleanKey) as Record<string, unknown> | undefined;

    if (!existingUserSess) {
      db.prepare(`UPDATE customer_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        userId,
        Number(gs.id)
      );
    } else {
      const guestApproved = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_task_submissions WHERE session_key = ? AND product_id = ? AND status = 'Approved'`
          )
          .get(cleanKey, productId) as { cnt: number }
      ).cnt;
      const userApproved = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_task_submissions WHERE session_key = ? AND product_id = ? AND status = 'Approved'`
          )
          .get(String(existingUserSess.session_key), productId) as { cnt: number }
      ).cnt;

      // Keep whichever session has higher verified progress as the user's primary active session
      if (guestApproved > userApproved && !existingUserSess.unlocked_special_price) {
        db.prepare(`UPDATE customer_task_sessions SET user_id = NULL WHERE id = ?`).run(Number(existingUserSess.id));
        db.prepare(`UPDATE customer_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
          userId,
          Number(gs.id)
        );
      }
    }
  }

  db.prepare(
    `UPDATE customer_task_submissions SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);

  // Also bind guest Stitch My Dress (tailor_design) task sessions
  const tdGuestSessions = db
    .prepare(`SELECT * FROM tailor_design_task_sessions WHERE session_key = ? AND (user_id IS NULL OR user_id = ?)`)
    .all(cleanKey, userId) as Array<Record<string, unknown>>;
  for (const gs of tdGuestSessions) {
    const tdId = Number(gs.tailor_design_id);
    const existingTdUser = db
      .prepare(
        `SELECT * FROM tailor_design_task_sessions
         WHERE user_id = ? AND tailor_design_id = ? AND session_key != ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(userId, tdId, cleanKey) as Record<string, unknown> | undefined;
    if (!existingTdUser) {
      db.prepare(`UPDATE tailor_design_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        userId,
        Number(gs.id)
      );
    } else {
      const guestApproved = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM tailor_design_task_submissions WHERE session_key = ? AND tailor_design_id = ? AND status = 'Approved'`
          )
          .get(cleanKey, tdId) as { cnt: number }
      ).cnt;
      const userApproved = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM tailor_design_task_submissions WHERE session_key = ? AND tailor_design_id = ? AND status = 'Approved'`
          )
          .get(String(existingTdUser.session_key), tdId) as { cnt: number }
      ).cnt;

      if (guestApproved > userApproved && !existingTdUser.unlocked_special_price) {
        db.prepare(`UPDATE tailor_design_task_sessions SET user_id = NULL WHERE id = ?`).run(Number(existingTdUser.id));
        db.prepare(`UPDATE tailor_design_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
          userId,
          Number(gs.id)
        );
      }
    }
  }
  db.prepare(
    `UPDATE tailor_design_task_submissions SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);
}

function mapTaskGameRow(row: Record<string, unknown>): TaskGameRecord {
  let config: TaskGameConfig = {};
  try {
    config = JSON.parse(String(row.config_json || '{}')) as TaskGameConfig;
  } catch {
    config = {};
  }
  const prodRows = db
    .prepare(`SELECT product_id FROM product_tasks WHERE task_id = ? ORDER BY product_id ASC`)
    .all(Number(row.id)) as Array<{ product_id: number }>;
  const taskType = String(row.task_type) as TaskGameType;

  return {
    id: Number(row.id),
    title: String(row.title),
    kind: row.kind === 'task' ? 'task' : 'game',
    taskType,
    coreType: normalizeCoreChallengeType(taskType),
    description: String(row.description || ''),
    instructions: String(row.instructions || ''),
    verificationMode:
      row.verification_mode === 'ai_vision' || row.verification_mode === 'admin_review'
        ? row.verification_mode
        : 'deterministic',
    config,
    isActive: Boolean(row.is_active),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    assignedProductIds: prodRows.map((p) => Number(p.product_id)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function isTaskExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const ms = Date.parse(expiresAt);
  return Number.isFinite(ms) && ms < Date.now();
}

export function qualifyReferralVisitOrSignup(params: {
  referralCode: string;
  visitorKey?: string;
  visitorUserId?: number | null;
  visitorEmail?: string;
  ipHash?: string;
  uaHash?: string;
  isSignup?: boolean;
}): {
  recorded: boolean;
  qualified: boolean;
  reason: string;
} {
  const cleanCode = String(params.referralCode || '').trim().toUpperCase();
  if (!cleanCode || !cleanCode.startsWith('ZENZE-')) {
    return { recorded: false, qualified: false, reason: 'Invalid referral code format.' };
  }

  // Locate matching referral challenge instance on server (catalog product OR Stitch My Dress tailor design)
  const productCandidates = db
    .prepare(
      `SELECT sci.*, p.slug AS product_slug, 'product' AS target_type
       FROM session_challenge_instances sci
       JOIN products p ON p.id = sci.product_id
       WHERE sci.core_type = 'referral_challenge'`
    )
    .all() as Array<Record<string, unknown>>;

  const tdCandidates = db
    .prepare(
      `SELECT tdci.*, 'tailor_design' AS target_type
       FROM tailor_design_challenge_instances tdci
       JOIN tailor_designs td ON td.id = tdci.tailor_design_id
       WHERE tdci.core_type = 'referral_challenge'`
    )
    .all() as Array<Record<string, unknown>>;

  const targetInstance = [...productCandidates, ...tdCandidates].find((row) => {
    const scopeId =
      row.target_type === 'tailor_design'
        ? -Number(row.tailor_design_id)
        : Number(row.product_id);
    const computed = buildDeterministicReferralCode(
      String(row.session_key),
      scopeId,
      Number(row.task_id)
    );
    return computed === cleanCode;
  });

  if (!targetInstance) {
    return { recorded: false, qualified: false, reason: 'Referral invitation not found.' };
  }

  const isTailorDesignTarget = targetInstance.target_type === 'tailor_design';
  const referrerSessionKey = String(targetInstance.session_key);
  const entityId = isTailorDesignTarget
    ? Number(targetInstance.tailor_design_id)
    : Number(targetInstance.product_id);
  const productId = isTailorDesignTarget ? -entityId : entityId;
  const taskId = Number(targetInstance.task_id);
  const sessRow = (isTailorDesignTarget
    ? db
        .prepare(`SELECT user_id FROM tailor_design_task_sessions WHERE session_key = ? AND tailor_design_id = ?`)
        .get(referrerSessionKey, entityId)
    : db
        .prepare(`SELECT user_id FROM customer_task_sessions WHERE session_key = ? AND product_id = ?`)
        .get(referrerSessionKey, entityId)) as { user_id: number | null } | undefined;
  const referrerUserId = sessRow?.user_id ? Number(sessRow.user_id) : null;

  const visitorKey = String(params.visitorKey || '').trim();
  const visitorEmail = String(params.visitorEmail || '').trim().toLowerCase();
  const ipHash = String(params.ipHash || '');
  const uaHash = String(params.uaHash || '');

  // Self-referral blocking rules
  if (visitorKey && visitorKey === referrerSessionKey) {
    db.prepare(
      `INSERT INTO referral_events (
        referral_code, referrer_session_key, referrer_user_id, task_id, product_id,
        visitor_key, visitor_user_id, visitor_email, ip_hash, ua_hash, status, block_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'blocked_self', 'Same browser session cannot self-refer.')`
    ).run(cleanCode, referrerSessionKey, referrerUserId, taskId, productId, visitorKey, params.visitorUserId ?? null, visitorEmail, ipHash, uaHash);
    return { recorded: true, qualified: false, reason: 'Self-referral blocked (same session).' };
  }

  if (referrerUserId && params.visitorUserId && referrerUserId === params.visitorUserId) {
    db.prepare(
      `INSERT INTO referral_events (
        referral_code, referrer_session_key, referrer_user_id, task_id, product_id,
        visitor_key, visitor_user_id, visitor_email, ip_hash, ua_hash, status, block_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'blocked_self', 'Same customer account cannot self-refer.')`
    ).run(cleanCode, referrerSessionKey, referrerUserId, taskId, productId, visitorKey, params.visitorUserId, visitorEmail, ipHash, uaHash);
    return { recorded: true, qualified: false, reason: 'Self-referral blocked (same customer account).' };
  }

  // Prevent duplicate qualification from the same visitor identity
  const existingQualified = db
    .prepare(
      `SELECT id FROM referral_events
       WHERE referral_code = ? AND status = 'qualified'
       AND (
         (? != '' AND visitor_key = ?)
         OR (? IS NOT NULL AND visitor_user_id = ?)
         OR (? != '' AND visitor_email = ?)
       )
       LIMIT 1`
    )
    .get(
      cleanCode,
      visitorKey,
      visitorKey,
      params.visitorUserId ?? null,
      params.visitorUserId ?? null,
      visitorEmail,
      visitorEmail
    );

  if (existingQualified) {
    return { recorded: false, qualified: false, reason: 'Referral already credited for this guest.' };
  }

  const nextStatus = params.isSignup ? 'qualified' : 'visited';
  const blockReason = '';

  db.prepare(
    `INSERT INTO referral_events (
      referral_code, referrer_session_key, referrer_user_id, task_id, product_id,
      visitor_key, visitor_user_id, visitor_email, ip_hash, ua_hash, status, block_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cleanCode,
    referrerSessionKey,
    referrerUserId,
    taskId,
    productId,
    visitorKey,
    params.visitorUserId ?? null,
    visitorEmail,
    ipHash,
    uaHash,
    nextStatus,
    blockReason
  );

  // If qualified, automatically approve the referrer's referral_challenge if threshold met
  if (nextStatus === 'qualified') {
    const taskRow = db.prepare(`SELECT config_json FROM tasks_and_games WHERE id = ?`).get(taskId) as
      | { config_json: string }
      | undefined;
    let reqCount = 1;
    try {
      const cfg = JSON.parse(String(taskRow?.config_json || '{}')) as TaskGameConfig;
      reqCount = Math.max(1, Number(cfg.requiredQualifiedReferrals || 1));
    } catch {
      reqCount = 1;
    }
    const progress = getReferralProgressForSession({
      sessionKey: referrerSessionKey,
      productId,
      taskId,
      requiredCount: reqCount,
    });
    if (progress.met) {
      if (isTailorDesignTarget) {
        db.prepare(
          `INSERT INTO tailor_design_task_submissions (
            session_key, tailor_design_id, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'Approved', ?, 'Verified friend referral completed.')
          ON CONFLICT(session_key, tailor_design_id, task_id) DO UPDATE SET
            status = 'Approved',
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(referrerSessionKey, entityId, taskId, referrerUserId, cleanCode);

        db.prepare(
          `UPDATE tailor_design_challenge_instances SET completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now')
           WHERE session_key = ? AND tailor_design_id = ? AND task_id = ?`
        ).run(referrerSessionKey, entityId, taskId);

        const tdRow = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(entityId) as
          | Record<string, unknown>
          | undefined;
        if (tdRow) {
          buildTailorDesignTaskSessionResponse({
            designRow: tdRow,
            sessionKey: referrerSessionKey,
            userId: referrerUserId,
          });
        }
      } else {
        db.prepare(
          `INSERT INTO customer_task_submissions (
            session_key, product_id, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'Approved', ?, 'Verified friend referral completed.')
          ON CONFLICT(session_key, product_id, task_id) DO UPDATE SET
            status = 'Approved',
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(referrerSessionKey, entityId, taskId, referrerUserId, cleanCode);

        db.prepare(
          `UPDATE session_challenge_instances SET completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now')
           WHERE session_key = ? AND product_id = ? AND task_id = ?`
        ).run(referrerSessionKey, entityId, taskId);

        const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(entityId) as
          | Record<string, unknown>
          | undefined;
        if (prod) {
          buildCustomerTaskSessionResponse({
            productRow: prod,
            sessionKey: referrerSessionKey,
            userId: referrerUserId,
          });
        }
      }
    }
  }

  return {
    recorded: true,
    qualified: nextStatus === 'qualified',
    reason: nextStatus === 'qualified' ? 'Referral verified and credited.' : 'Referral visit logged (awaiting guest engagement or registration).',
  };
}

function normalizeDraft(raw: unknown): AiProductDraft {
  const base = createEmptyAiProductDraft();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AiProductDraft>;
  return {
    ...base,
    ...r,
    availableSizes: Array.isArray(r.availableSizes) && r.availableSizes.length > 0 ? r.availableSizes : base.availableSizes,
    colors: Array.isArray(r.colors) ? r.colors : [],
    extraImages: Array.isArray(r.extraImages) ? r.extraImages : [],
    generatedViews: Array.isArray(r.generatedViews) ? r.generatedViews : [],
    productHighlights: Array.isArray(r.productHighlights) ? r.productHighlights : [],
    productTags: Array.isArray(r.productTags) ? r.productTags : [],
    styleTags: Array.isArray(r.styleTags) ? r.styleTags : [],
    attachTaskIds: Array.isArray(r.attachTaskIds) ? r.attachTaskIds : [],
  };
}

function getOrCreateAdminAiSession(adminEmail: string): Record<string, unknown> {
  const existing = db
    .prepare(`SELECT * FROM ai_admin_sessions WHERE status = 'active' ORDER BY id DESC LIMIT 1`)
    .get() as Record<string, unknown> | undefined;
  if (existing) return existing;

  const emptyDraft = createEmptyAiProductDraft();
  const info = db
    .prepare(`INSERT INTO ai_admin_sessions (admin_email, draft_json, pending_action_json, status) VALUES (?, ?, 'null', 'active')`)
    .run(adminEmail, JSON.stringify(emptyDraft));
  const sessionId = Number(info.lastInsertRowid);
  db.prepare(
    `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
  ).run(
    sessionId,
    'Welcome to ZENZE AI Admin Assistant. Tell me what product you want to upload or upload the front and back garment photos to get started.'
  );
  return db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
}

function hydrateAiSessionState(sessionRow: Record<string, unknown>): AiAdminSessionState {
  const sessionId = Number(sessionRow.id);
  let draft = createEmptyAiProductDraft();
  try {
    draft = normalizeDraft(JSON.parse(String(sessionRow.draft_json || '{}')));
  } catch {
    draft = createEmptyAiProductDraft();
  }
  let pendingOrderAction: AiPendingOrderAction | null = null;
  try {
    const parsedAction = JSON.parse(String(sessionRow.pending_action_json || 'null'));
    if (parsedAction && typeof parsedAction === 'object') {
      pendingOrderAction = parsedAction as AiPendingOrderAction;
    }
  } catch {
    pendingOrderAction = null;
  }

  const msgRows = db
    .prepare(`SELECT * FROM ai_admin_messages WHERE session_id = ? ORDER BY id ASC LIMIT 80`)
    .all(sessionId) as Array<Record<string, unknown>>;

  const messages: AiChatMessage[] = msgRows.map((m) => {
    let imgs: string[] = [];
    try {
      imgs = JSON.parse(String(m.image_urls_json || '[]')) as string[];
    } catch {
      imgs = [];
    }
    return {
      id: Number(m.id),
      sessionId,
      role: m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content || ''),
      imageUrls: Array.isArray(imgs) ? imgs : [],
      createdAt: String(m.created_at),
    };
  });

  const smartPricing = evaluateSmartPricing(draft);
  const { completionPercent, missingFields } = computeDraftCompleteness(draft);

  return {
    sessionId,
    draft,
    smartPricing,
    completionPercent,
    missingFields,
    pendingOrderAction,
    messages,
  };
}

export function buildCustomerTaskSessionResponse(params: {
  productRow: Record<string, unknown>;
  sessionKey: string;
  userId?: number | null;
}): CustomerProductTaskSession {
  const productId = Number(params.productRow.id);
  let cleanKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

  const normalBreakdown = calculateCustomerPriceBreakdown({
    productId,
    productType: params.productRow.product_type as ProductType,
    categoryId: Number(params.productRow.category_id),
    advancePercentage: Number(params.productRow.advance_percentage),
    quantity: 1,
    includeDelivery: false,
    userId: params.userId ?? null,
    taskUnlockedSpecialPrice: false,
  });

  const primaryImgRow = db
    .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`)
    .get(productId) as { image_url: string } | undefined;
  const primaryImageUrl = primaryImgRow ? String(primaryImgRow.image_url) : '/challenge-art/taj-mahal.svg';

  const isTasksEnabled = Boolean(params.productRow.tasks_enabled);
  const rawSpecial = params.productRow.task_completion_price;
  const hasSpecialNum = isTasksEnabled && rawSpecial !== null && rawSpecial !== undefined && Number(rawSpecial) > 0;

  if (!isTasksEnabled || !hasSpecialNum) {
    return {
      sessionKey: cleanKey,
      targetType: 'product',
      tasksEnabled: isTasksEnabled,
      productId,
      productName: String(params.productRow.name),
      productSlug: String(params.productRow.slug || ''),
      productImageUrl: primaryImageUrl,
      normalPrice: normalBreakdown.unitTotal,
      specialPrice: null,
      hasSpecialOffer: false,
      unlockedSpecialPrice: false,
      unlockedAt: null,
      totalRequired: 0,
      approvedCount: 0,
      tasks: [],
    };
  }

  // Fetch all currently active, non-expired assigned tasks for this product
  const assignedRows = db
    .prepare(
      `SELECT tg.*
       FROM product_tasks pt
       JOIN tasks_and_games tg ON tg.id = pt.task_id
       WHERE pt.product_id = ? AND tg.is_active = 1
       ORDER BY pt.display_order ASC, tg.id ASC`
    )
    .all(productId) as Array<Record<string, unknown>>;

  let activeTasks = assignedRows
    .map(mapTaskGameRow)
    .filter((t) => t.isActive && !isTaskExpired(t.expiresAt));

  // If product has special pricing enabled but no explicit active product_tasks, draw from global active challenges
  if (activeTasks.length === 0 && hasSpecialNum) {
    const globalRows = db
      .prepare(`SELECT * FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`)
      .all() as Array<Record<string, unknown>>;
    activeTasks = globalRows
      .map(mapTaskGameRow)
      .filter((t) => t.isActive && !isTaskExpired(t.expiresAt));
  }

  const activeMap = new Map(activeTasks.map((t) => [t.id, t]));

  let sessionRow = db
    .prepare(`SELECT * FROM customer_task_sessions WHERE session_key = ? AND product_id = ?`)
    .get(cleanKey, productId) as Record<string, unknown> | undefined;

  // Prevent cross-account session leakage if a different customer logs in on the same browser
  if (params.userId && sessionRow && sessionRow.user_id && Number(sessionRow.user_id) !== params.userId) {
    sessionRow = undefined;
    cleanKey = `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  }

  // If authenticated customer logs in on a clean browser or missing local key, restore their existing user session
  if (params.userId) {
    const existingUserSess = db
      .prepare(
        `SELECT * FROM customer_task_sessions
         WHERE user_id = ? AND product_id = ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(params.userId, productId) as Record<string, unknown> | undefined;

    if (!sessionRow && existingUserSess) {
      sessionRow = existingUserSess;
      cleanKey = String(existingUserSess.session_key);
    } else if (sessionRow && existingUserSess && String(existingUserSess.session_key) !== cleanKey) {
      const currSubs = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_task_submissions WHERE session_key = ? AND product_id = ? AND status != 'Not Started'`
          )
          .get(cleanKey, productId) as { cnt: number }
      ).cnt;
      const prevSubs = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_task_submissions WHERE session_key = ? AND product_id = ? AND status != 'Not Started'`
          )
          .get(String(existingUserSess.session_key), productId) as { cnt: number }
      ).cnt;

      if (currSubs === 0 && (prevSubs > 0 || Boolean(existingUserSess.unlocked_special_price))) {
        sessionRow = existingUserSess;
        cleanKey = String(existingUserSess.session_key);
      }
    }
  }

  let orderedTaskIds: number[] = [];
  if (!sessionRow) {
    // Random 6-from-9 Engine: pick up to 6 distinct active game/challenge types
    orderedTaskIds = selectSixFromNineTasks({
      activeTasks,
      sessionKey: cleanKey,
      productId,
      userId: params.userId ?? null,
    });
    db.prepare(
      `INSERT INTO customer_task_sessions (session_key, product_id, user_id, assigned_task_ids_json, unlocked_special_price)
       VALUES (?, ?, ?, ?, 0)`
    ).run(cleanKey, productId, params.userId ?? null, JSON.stringify(orderedTaskIds));
    sessionRow = db
      .prepare(`SELECT * FROM customer_task_sessions WHERE session_key = ? AND product_id = ?`)
      .get(cleanKey, productId) as Record<string, unknown>;
  } else {
    try {
      const saved = JSON.parse(String(sessionRow.assigned_task_ids_json || '[]')) as number[];
      orderedTaskIds = Array.isArray(saved) ? saved.filter((id) => activeMap.has(id)) : [];
    } catch {
      orderedTaskIds = [];
    }
    const targetCap = Math.min(6, new Set(activeTasks.map((t) => normalizeCoreChallengeType(t.taskType))).size);
    if (orderedTaskIds.length === 0 || (orderedTaskIds.length < targetCap && activeTasks.length >= targetCap)) {
      const presentCoreTypes = new Set(
        orderedTaskIds
          .map((id) => activeMap.get(id))
          .filter((t): t is TaskGameRecord => Boolean(t))
          .map((t) => normalizeCoreChallengeType(t.taskType))
      );
      const candidates = fisherYatesShuffle(
        activeTasks.filter((t) => !orderedTaskIds.includes(t.id) && !presentCoreTypes.has(normalizeCoreChallengeType(t.taskType)))
      );
      for (const c of candidates) {
        if (orderedTaskIds.length >= targetCap) break;
        const cCore = normalizeCoreChallengeType(c.taskType);
        if (!presentCoreTypes.has(cCore)) {
          presentCoreTypes.add(cCore);
          orderedTaskIds.push(c.id);
        }
      }
      db.prepare(
        `UPDATE customer_task_sessions SET assigned_task_ids_json = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(JSON.stringify(orderedTaskIds), Number(sessionRow.id));
    }
    if (params.userId && !sessionRow.user_id) {
      db.prepare(`UPDATE customer_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        params.userId,
        Number(sessionRow.id)
      );
    }
  }

  const subRowsBefore = db
    .prepare(`SELECT * FROM customer_task_submissions WHERE session_key = ? AND product_id = ?`)
    .all(cleanKey, productId) as Array<Record<string, unknown>>;
  const subByTaskIdBefore = new Map(subRowsBefore.map((s) => [Number(s.task_id), s]));

  // Heal existing incomplete sessions that previously drew a non-deterministic slot (e.g. social_share)
  if (!Boolean(sessionRow.unlocked_special_price) && orderedTaskIds.length > 0) {
    const usedCoreTypes = new Set(
      orderedTaskIds
        .map((id) => activeMap.get(id))
        .filter((t): t is TaskGameRecord => Boolean(t))
        .map((t) => normalizeCoreChallengeType(t.taskType))
    );
    const deterministicPool = activeTasks.filter((t) => t.verificationMode === 'deterministic');
    let changedSlots = false;
    orderedTaskIds = orderedTaskIds.map((taskId) => {
      const curr = activeMap.get(taskId);
      if (!curr || curr.verificationMode === 'deterministic') return taskId;
      const prevSubStatus = String(subByTaskIdBefore.get(taskId)?.status || 'Not Started');
      if (prevSubStatus === 'Approved' || prevSubStatus === 'Admin Review') return taskId;
      const replacement = deterministicPool.find(
        (cand) => !orderedTaskIds.includes(cand.id) && !usedCoreTypes.has(normalizeCoreChallengeType(cand.taskType))
      );
      if (!replacement) return taskId;
      usedCoreTypes.delete(normalizeCoreChallengeType(curr.taskType));
      usedCoreTypes.add(normalizeCoreChallengeType(replacement.taskType));
      changedSlots = true;
      return replacement.id;
    });
    if (changedSlots) {
      db.prepare(
        `UPDATE customer_task_sessions SET assigned_task_ids_json = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(JSON.stringify(orderedTaskIds), Number(sessionRow.id));
    }
  }

  const subRows = changedOrSameSubs();
  function changedOrSameSubs() {
    return db
      .prepare(`SELECT * FROM customer_task_submissions WHERE session_key = ? AND product_id = ?`)
      .all(cleanKey, productId) as Array<Record<string, unknown>>;
  }
  const subByTaskId = new Map(subRows.map((s) => [Number(s.task_id), s]));

  const items: CustomerProductTaskItem[] = [];
  for (let index = 0; index < orderedTaskIds.length; index++) {
    const taskId = orderedTaskIds[index];
    const t = activeMap.get(taskId);
    if (!t) continue;
    const sub = subByTaskId.get(taskId);
    const coreType = normalizeCoreChallengeType(t.taskType);
    const timing = getDefaultDifficultyAndTiming(coreType, t.config);
    const instance = getOrCreateChallengeInstance({
      task: t,
      sessionKey: cleanKey,
      productRow: params.productRow,
      primaryImageUrl,
    });
    const publicConfig = refreshPublicConfigForInstance({ instance, task: t });

    items.push({
      taskId: t.id,
      instanceId: instance.instance_id,
      title: t.title,
      kind: t.kind,
      taskType: t.taskType,
      coreType,
      description: t.description,
      instructions: t.instructions,
      verificationMode: t.verificationMode,
      difficulty: 'medium',
      estimatedTimeSec: timing.estimatedTimeSec,
      minCompletionSec: Number(instance.min_completion_sec ?? timing.minCompletionSec),
      timeLimitSec: Number(instance.time_limit_sec ?? timing.timeLimitSec),
      maxAttempts: Number(instance.max_attempts ?? timing.maxAttempts),
      attemptsUsed: Number(instance.attempts_used || 0),
      startedAt: instance.started_at ? String(instance.started_at) : null,
      completedAt: instance.completed_at ? String(instance.completed_at) : null,
      completionDurationSec:
        instance.completion_duration_sec !== null && instance.completion_duration_sec !== undefined
          ? Number(instance.completion_duration_sec)
          : null,
      aiGenerated: Boolean(instance.ai_generated),
      isRequired: true,
      displayOrder: items.length,
      publicConfig,
      status: (sub ? String(sub.status) : 'Not Started') as TaskSubmissionStatus,
      proofImageUrl: sub ? String(sub.proof_image_url || '') : '',
      submittedAnswer: sub ? String(sub.submitted_answer || '') : '',
      aiVerificationNotes: sub ? String(sub.ai_verification_notes || '') : '',
      adminReviewNotes: sub ? String(sub.admin_review_notes || '') : '',
      updatedAt: sub ? String(sub.updated_at || '') : null,
    });
  }

  const requiredSlots = Math.min(6, new Set(activeTasks.map((t) => normalizeCoreChallengeType(t.taskType))).size);
  const approvedCount = items.filter((i) => i.status === 'Approved').length;
  const allApproved =
    items.length > 0 &&
    items.length >= requiredSlots &&
    approvedCount === items.length &&
    hasSpecialNum;

  const currentlyUnlocked = Boolean(sessionRow.unlocked_special_price);
  if (allApproved !== currentlyUnlocked) {
    db.prepare(
      `UPDATE customer_task_sessions
       SET unlocked_special_price = ?,
           unlocked_at = CASE WHEN ? = 1 THEN COALESCE(unlocked_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(allApproved ? 1 : 0, allApproved ? 1 : 0, Number(sessionRow.id));
  }

  let specialPrice: number | null = null;
  if (hasSpecialNum) {
    const specialBreakdown = calculateCustomerPriceBreakdown({
      productId,
      productType: params.productRow.product_type as ProductType,
      categoryId: Number(params.productRow.category_id),
      advancePercentage: Number(params.productRow.advance_percentage),
      quantity: 1,
      includeDelivery: false,
      userId: params.userId ?? null,
      taskUnlockedSpecialPrice: true,
    });
    specialPrice = specialBreakdown.unitTotal;
  }

  return {
    sessionKey: cleanKey,
    targetType: 'product',
    tasksEnabled: true,
    productId,
    productName: String(params.productRow.name),
    productSlug: String(params.productRow.slug || ''),
    productImageUrl: primaryImageUrl,
    normalPrice: normalBreakdown.unitTotal,
    specialPrice,
    hasSpecialOffer: Boolean(hasSpecialNum && items.length > 0 && specialPrice !== null && specialPrice < normalBreakdown.unitTotal),
    unlockedSpecialPrice: allApproved,
    unlockedAt: allApproved ? (sessionRow.unlocked_at ? String(sessionRow.unlocked_at) : new Date().toISOString()) : null,
    totalRequired: items.length,
    approvedCount,
    tasks: items,
  };
}

export function buildTailorDesignTaskSessionResponse(params: {
  designRow: Record<string, unknown>;
  sessionKey: string;
  userId?: number | null;
}): CustomerProductTaskSession {
  const tailorDesignId = Number(params.designRow.id);
  let cleanKey = String(params.sessionKey || '').trim() || `zk_td_${crypto.randomBytes(8).toString('hex')}`;

  const fabricPrice = Number(
    params.designRow.fabric_price !== undefined && params.designRow.fabric_price !== null
      ? params.designRow.fabric_price
      : params.designRow.starting_price || 0
  );
  const stitchingCharges = Number(params.designRow.stitching_charges || 0);
  const normalPrice =
    Number(params.designRow.total_price || 0) > 0
      ? Number(params.designRow.total_price)
      : Math.max(0, fabricPrice + stitchingCharges);

  let primaryImageUrl = '/challenge-art/taj-mahal.svg';
  try {
    const imgs = JSON.parse(String(params.designRow.images_json || '[]')) as string[];
    if (Array.isArray(imgs) && imgs[0]) primaryImageUrl = String(imgs[0]);
  } catch {
    // fallback
  }

  const isTasksEnabled = Boolean(params.designRow.tasks_enabled);
  const rawSpecial = params.designRow.task_completion_price;
  const parsedSpecial =
    rawSpecial !== null && rawSpecial !== undefined && Number(rawSpecial) > 0 ? Number(rawSpecial) : null;
  const hasValidSpecial = isTasksEnabled && parsedSpecial !== null && parsedSpecial < normalPrice;

  if (!isTasksEnabled || !hasValidSpecial || parsedSpecial === null) {
    return {
      sessionKey: cleanKey,
      targetType: 'tailor_design',
      tailorDesignId,
      tasksEnabled: isTasksEnabled,
      productId: tailorDesignId,
      productName: String(params.designRow.title || 'Custom Tailor Design'),
      productSlug: String(params.designRow.design_code || ''),
      productImageUrl: primaryImageUrl,
      normalPrice,
      specialPrice: null,
      hasSpecialOffer: false,
      unlockedSpecialPrice: false,
      unlockedAt: null,
      totalRequired: 0,
      approvedCount: 0,
      tasks: [],
    };
  }

  const globalRows = db
    .prepare(`SELECT * FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`)
    .all() as Array<Record<string, unknown>>;
  const activeTasks = globalRows.map(mapTaskGameRow).filter((t) => t.isActive && !isTaskExpired(t.expiresAt));
  const activeMap = new Map(activeTasks.map((t) => [t.id, t]));

  let sessionRow = db
    .prepare(`SELECT * FROM tailor_design_task_sessions WHERE session_key = ? AND tailor_design_id = ?`)
    .get(cleanKey, tailorDesignId) as Record<string, unknown> | undefined;

  if (params.userId) {
    const existingUserSess = db
      .prepare(
        `SELECT * FROM tailor_design_task_sessions
         WHERE user_id = ? AND tailor_design_id = ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(params.userId, tailorDesignId) as Record<string, unknown> | undefined;

    if (!sessionRow && existingUserSess) {
      sessionRow = existingUserSess;
      cleanKey = String(existingUserSess.session_key);
    } else if (sessionRow && existingUserSess && String(existingUserSess.session_key) !== cleanKey) {
      const currSubs = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM tailor_design_task_submissions WHERE session_key = ? AND tailor_design_id = ? AND status != 'Not Started'`
          )
          .get(cleanKey, tailorDesignId) as { cnt: number }
      ).cnt;
      const prevSubs = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM tailor_design_task_submissions WHERE session_key = ? AND tailor_design_id = ? AND status != 'Not Started'`
          )
          .get(String(existingUserSess.session_key), tailorDesignId) as { cnt: number }
      ).cnt;
      if (currSubs === 0 && (prevSubs > 0 || Boolean(existingUserSess.unlocked_special_price))) {
        sessionRow = existingUserSess;
        cleanKey = String(existingUserSess.session_key);
      }
    }
  }

  let orderedTaskIds: number[] = [];
  if (!sessionRow) {
    orderedTaskIds = selectSixFromNineTasks({
      activeTasks,
      sessionKey: cleanKey,
      productId: -tailorDesignId,
      userId: params.userId ?? null,
    });
    db.prepare(
      `INSERT INTO tailor_design_task_sessions (session_key, tailor_design_id, user_id, assigned_task_ids_json, unlocked_special_price)
       VALUES (?, ?, ?, ?, 0)`
    ).run(cleanKey, tailorDesignId, params.userId ?? null, JSON.stringify(orderedTaskIds));
    sessionRow = db
      .prepare(`SELECT * FROM tailor_design_task_sessions WHERE session_key = ? AND tailor_design_id = ?`)
      .get(cleanKey, tailorDesignId) as Record<string, unknown>;
  } else {
    try {
      const saved = JSON.parse(String(sessionRow.assigned_task_ids_json || '[]')) as number[];
      orderedTaskIds = Array.isArray(saved) ? saved.filter((id) => activeMap.has(id)) : [];
    } catch {
      orderedTaskIds = [];
    }
    const targetCap = Math.min(6, new Set(activeTasks.map((t) => normalizeCoreChallengeType(t.taskType))).size);
    if (orderedTaskIds.length === 0 || (orderedTaskIds.length < targetCap && activeTasks.length >= targetCap)) {
      const presentCoreTypes = new Set(
        orderedTaskIds
          .map((id) => activeMap.get(id))
          .filter((t): t is TaskGameRecord => Boolean(t))
          .map((t) => normalizeCoreChallengeType(t.taskType))
      );
      const candidates = fisherYatesShuffle(
        activeTasks.filter((t) => !orderedTaskIds.includes(t.id) && !presentCoreTypes.has(normalizeCoreChallengeType(t.taskType)))
      );
      for (const c of candidates) {
        if (orderedTaskIds.length >= targetCap) break;
        const cCore = normalizeCoreChallengeType(c.taskType);
        if (!presentCoreTypes.has(cCore)) {
          presentCoreTypes.add(cCore);
          orderedTaskIds.push(c.id);
        }
      }
      db.prepare(
        `UPDATE tailor_design_task_sessions SET assigned_task_ids_json = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(JSON.stringify(orderedTaskIds), Number(sessionRow.id));
    }
    if (params.userId && !sessionRow.user_id) {
      db.prepare(`UPDATE tailor_design_task_sessions SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        params.userId,
        Number(sessionRow.id)
      );
    }
  }

  const subRows = db
    .prepare(`SELECT * FROM tailor_design_task_submissions WHERE session_key = ? AND tailor_design_id = ?`)
    .all(cleanKey, tailorDesignId) as Array<Record<string, unknown>>;
  const subByTaskId = new Map(subRows.map((s) => [Number(s.task_id), s]));

  const items: CustomerProductTaskItem[] = [];
  for (let index = 0; index < orderedTaskIds.length; index++) {
    const taskId = orderedTaskIds[index];
    const t = activeMap.get(taskId);
    if (!t) continue;
    const sub = subByTaskId.get(taskId);
    const coreType = normalizeCoreChallengeType(t.taskType);
    const timing = getDefaultDifficultyAndTiming(coreType, t.config);
    const instance = getOrCreateChallengeInstance({
      task: t,
      sessionKey: cleanKey,
      productRow: params.designRow,
      primaryImageUrl,
      targetType: 'tailor_design',
    });
    const publicConfig = refreshPublicConfigForInstance({ instance, task: t });

    items.push({
      taskId: t.id,
      instanceId: instance.instance_id,
      title: t.title,
      kind: t.kind,
      taskType: t.taskType,
      coreType,
      description: t.description,
      instructions: t.instructions,
      verificationMode: t.verificationMode,
      difficulty: 'medium',
      estimatedTimeSec: timing.estimatedTimeSec,
      minCompletionSec: Number(instance.min_completion_sec ?? timing.minCompletionSec),
      timeLimitSec: Number(instance.time_limit_sec ?? timing.timeLimitSec),
      maxAttempts: Number(instance.max_attempts ?? timing.maxAttempts),
      attemptsUsed: Number(instance.attempts_used || 0),
      startedAt: instance.started_at ? String(instance.started_at) : null,
      completedAt: instance.completed_at ? String(instance.completed_at) : null,
      completionDurationSec:
        instance.completion_duration_sec !== null && instance.completion_duration_sec !== undefined
          ? Number(instance.completion_duration_sec)
          : null,
      aiGenerated: Boolean(instance.ai_generated),
      isRequired: true,
      displayOrder: items.length,
      publicConfig,
      status: (sub ? String(sub.status) : 'Not Started') as TaskSubmissionStatus,
      proofImageUrl: sub ? String(sub.proof_image_url || '') : '',
      submittedAnswer: sub ? String(sub.submitted_answer || '') : '',
      aiVerificationNotes: sub ? String(sub.ai_verification_notes || '') : '',
      adminReviewNotes: sub ? String(sub.admin_review_notes || '') : '',
      updatedAt: sub ? String(sub.updated_at || '') : null,
    });
  }

  const requiredSlots = Math.min(6, new Set(activeTasks.map((t) => normalizeCoreChallengeType(t.taskType))).size);
  const approvedCount = items.filter((i) => i.status === 'Approved').length;
  const allApproved =
    items.length > 0 &&
    items.length >= requiredSlots &&
    approvedCount === items.length &&
    hasValidSpecial;

  const currentlyUnlocked = Boolean(sessionRow.unlocked_special_price);
  if (allApproved !== currentlyUnlocked) {
    db.prepare(
      `UPDATE tailor_design_task_sessions
       SET unlocked_special_price = ?,
           unlocked_at = CASE WHEN ? = 1 THEN COALESCE(unlocked_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(allApproved ? 1 : 0, allApproved ? 1 : 0, Number(sessionRow.id));
  }

  return {
    sessionKey: cleanKey,
    targetType: 'tailor_design',
    tailorDesignId,
    tasksEnabled: true,
    productId: tailorDesignId,
    productName: String(params.designRow.title || 'Custom Tailor Design'),
    productSlug: String(params.designRow.design_code || ''),
    productImageUrl: primaryImageUrl,
    normalPrice,
    specialPrice: parsedSpecial,
    hasSpecialOffer: Boolean(items.length > 0 && parsedSpecial < normalPrice),
    unlockedSpecialPrice: allApproved,
    unlockedAt: allApproved ? (sessionRow.unlocked_at ? String(sessionRow.unlocked_at) : new Date().toISOString()) : null,
    totalRequired: items.length,
    approvedCount,
    tasks: items,
  };
}

export function registerSmartAdminAndTaskRoutes(app: Express): void {
  // ==================== AI ADMIN ASSISTANT ====================

  app.get('/api/admin/ai/session', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    res.json({ session: hydrateAiSessionState(sessionRow) });
  });

  app.delete('/api/admin/ai/session', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const current = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(current.id);
    const emptyDraft = createEmptyAiProductDraft();
    db.prepare(
      `UPDATE ai_admin_sessions SET draft_json = ?, pending_action_json = 'null', updated_at = datetime('now') WHERE id = ?`
    ).run(JSON.stringify(emptyDraft), sessionId);
    db.prepare(`DELETE FROM ai_admin_messages WHERE session_id = ?`).run(sessionId);
    db.prepare(
      `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
    ).run(
      sessionId,
      'Conversation cleared. Ready for your next ZENZE garment — tell me what you are uploading or attach front and back pictures.'
    );
    const updated = db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
    res.json({ session: hydrateAiSessionState(updated) });
  });

  app.post('/api/admin/ai/draft', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(sessionRow.id);
    const body = (req.body || {}) as {
      draftUpdates?: Partial<AiProductDraft>;
      regenerateViews?: boolean;
      resetDraft?: boolean;
    };

    let draft = body.resetDraft
      ? createEmptyAiProductDraft()
      : normalizeDraft(JSON.parse(String(sessionRow.draft_json || '{}')));

    if (body.draftUpdates && typeof body.draftUpdates === 'object') {
      draft = normalizeDraft({ ...draft, ...body.draftUpdates });
    }

    if (body.regenerateViews || ((draft.frontImageUrl || draft.backImageUrl) && draft.generatedViews.length === 0)) {
      draft.generatedViews = buildStudioViewsFromPhotos(
        draft.frontImageUrl,
        draft.backImageUrl,
        draft.name || draft.dressType || 'ZENZE Garment'
      );
    }

    db.prepare(`UPDATE ai_admin_sessions SET draft_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
      JSON.stringify(draft),
      sessionId
    );
    const updated = db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
    res.json({ session: hydrateAiSessionState(updated) });
  });

  const activePublishSessions = new Set<number>();
  const activeOrderActionSessions = new Set<number>();

  app.get('/api/admin/ai/models', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const overview = await getGeminiModelOverview();
      res.json(overview);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not inspect Gemini models.' });
    }
  });

  function buildTurnContextAndPersistImages(
    sessionId: number,
    currentState: AiAdminSessionState,
    uploadedImages: string[]
  ) {
    const workingDraft: AiProductDraft = { ...currentState.draft };
    for (const imgUrl of uploadedImages) {
      if (!workingDraft.frontImageUrl) {
        workingDraft.frontImageUrl = imgUrl;
      } else if (!workingDraft.backImageUrl && imgUrl !== workingDraft.frontImageUrl) {
        workingDraft.backImageUrl = imgUrl;
      } else if (
        imgUrl !== workingDraft.frontImageUrl &&
        imgUrl !== workingDraft.backImageUrl &&
        !workingDraft.extraImages.includes(imgUrl)
      ) {
        workingDraft.extraImages = [...workingDraft.extraImages, imgUrl];
      }
    }

    if (uploadedImages.length > 0 && (workingDraft.frontImageUrl || workingDraft.backImageUrl)) {
      workingDraft.generatedViews = buildStudioViewsFromPhotos(
        workingDraft.frontImageUrl,
        workingDraft.backImageUrl,
        workingDraft.name || workingDraft.dressType || 'ZENZE Garment'
      );
      db.prepare(`UPDATE ai_admin_sessions SET draft_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
        JSON.stringify(workingDraft),
        sessionId
      );
    }

    const categoriesRows = db
      .prepare(`SELECT * FROM categories WHERE is_active = 1 ORDER BY display_order ASC`)
      .all() as Array<Record<string, unknown>>;
    const categories: Category[] = categoriesRows.map((c) => ({
      id: Number(c.id),
      name: String(c.name),
      slug: String(c.slug),
      description: String(c.description || ''),
      parentSection: String(c.parent_section) as Category['parentSection'],
      imageUrl: c.image_url ? String(c.image_url) : undefined,
      displayOrder: Number(c.display_order || 0),
      isActive: Boolean(c.is_active),
    }));

    const availableTasks = (
      db.prepare(`SELECT * FROM tasks_and_games ORDER BY id DESC LIMIT 20`).all() as Array<Record<string, unknown>>
    ).map(mapTaskGameRow);

    const recentOrdersRaw = db
      .prepare(
        `SELECT id, order_number, customer_name, total_amount, order_pricing_type, payment_status, order_status
         FROM orders ORDER BY id DESC LIMIT 20`
      )
      .all() as Array<Record<string, unknown>>;
    const recentOrders = recentOrdersRaw.map((o) => ({
      id: Number(o.id),
      orderNumber: String(o.order_number),
      customerName: String(o.customer_name),
      totalAmount: Number(o.total_amount),
      orderPricingType: String(o.order_pricing_type || 'normal'),
      paymentStatus: String(o.payment_status),
      orderStatus: String(o.order_status),
    }));

    const gameAnalytics = computeGameAbandonmentAnalytics().games;
    return { workingDraft, categories, availableTasks, recentOrders, gameAnalytics };
  }

  async function persistAssistantTurnResult(params: {
    sessionId: number;
    currentState: AiAdminSessionState;
    workingDraft: AiProductDraft;
    messageText: string;
    uploadedImages: string[];
    turn: {
      reply: string;
      draftUpdates: Partial<AiProductDraft>;
      proposedTask: {
        title: string;
        kind: 'task' | 'game';
        taskType: string;
        description: string;
        instructions: string;
        question?: string;
        options?: string[];
        correctOptionIndex?: number;
        scrambledWord?: string;
        answer?: string;
        hint?: string;
        puzzlePrompt?: string;
      } | null;
      proposedOrderAction: AiPendingOrderAction | null;
      proposedGameAction?: {
        actionType: 'generate_batch' | 'adjust_difficulty' | 'toggle_type' | 'analytics_report';
        coreType?: CoreChallengeType;
        count?: number;
        difficulty?: ChallengeDifficulty;
        timeLimitSec?: number;
        maxAttempts?: number;
        maxMoves?: number;
        enable?: boolean;
        reason?: string;
      } | null;
    };
  }): Promise<AiAdminSessionState> {
    const mergedDraft = normalizeDraft({ ...params.workingDraft, ...params.turn.draftUpdates });

    if (mergedDraft.frontImageUrl || mergedDraft.backImageUrl) {
      mergedDraft.generatedViews = buildStudioViewsFromPhotos(
        mergedDraft.frontImageUrl,
        mergedDraft.backImageUrl,
        mergedDraft.name || mergedDraft.dressType || 'ZENZE Garment'
      );
    }

    let finalReply = params.turn.reply;
    if (params.turn.proposedTask && params.turn.proposedTask.title) {
      const pt = params.turn.proposedTask;
      const safeTaskType = String(pt.taskType || 'fashion_intelligence');
      const coreType = normalizeCoreChallengeType(safeTaskType);
      const verMode =
        coreType === 'social_share'
          ? 'ai_vision'
          : 'deterministic';
      const cfg: TaskGameConfig = {
        question: pt.question ? String(pt.question) : undefined,
        options: Array.isArray(pt.options) ? pt.options.map((o) => String(o)) : undefined,
        correctOptionIndex: typeof pt.correctOptionIndex === 'number' ? pt.correctOptionIndex : undefined,
        scrambledWord: pt.scrambledWord ? String(pt.scrambledWord) : undefined,
        answer: pt.answer ? String(pt.answer) : undefined,
        hint: pt.hint ? String(pt.hint) : undefined,
        puzzlePrompt: pt.puzzlePrompt ? String(pt.puzzlePrompt) : undefined,
      };
      const safeTitle = String(pt.title).trim();
      const safeKind = pt.kind === 'task' ? 'task' : 'game';
      const safeDesc = String(pt.description || safeTitle);
      const safeInstr = String(pt.instructions || 'Complete this challenge to unlock your special offer.');
      const existingRecentTask = db
        .prepare(
          `SELECT id FROM tasks_and_games
           WHERE LOWER(title) = LOWER(?) AND task_type = ? AND created_at >= datetime('now', '-30 seconds')
           ORDER BY id DESC LIMIT 1`
        )
        .get(safeTitle, safeTaskType) as { id: number } | undefined;

      const createdTaskId = existingRecentTask
        ? Number(existingRecentTask.id)
        : Number(
            db
              .prepare(
                `INSERT INTO tasks_and_games (
                  title, kind, task_type, description, instructions, verification_mode, config_json, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
              )
              .run(safeTitle, safeKind, safeTaskType, safeDesc, safeInstr, verMode, JSON.stringify(cfg)).lastInsertRowid
          );
      mergedDraft.attachTaskIds = Array.from(new Set([...mergedDraft.attachTaskIds, createdTaskId]));
      finalReply = `${params.turn.reply}\n\n[${existingRecentTask ? 'Linked existing' : 'Created & linked'} challenge "${safeTitle}" (#${createdTaskId}) to this draft.]`;
    }

    if (params.turn.proposedGameAction) {
      const act = params.turn.proposedGameAction;
      if (act.actionType === 'generate_batch' && act.coreType) {
        const count = Math.max(1, Math.min(25, Number(act.count || 5)));
        const difficulty: ChallengeDifficulty = 'medium';
        const batch = await generateAiChallengesBatch({
          coreType: act.coreType,
          count,
          difficulty,
        });
        const ins = db.prepare(
          `INSERT INTO tasks_and_games (
            title, kind, task_type, description, instructions, verification_mode, config_json, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        );
        const insertedIds: number[] = [];
        for (const ch of batch.challenges) {
          const resIns = ins.run(
            ch.title,
            ch.kind,
            ch.taskType,
            ch.description,
            ch.instructions,
            ch.verificationMode,
            JSON.stringify(ch.config)
          );
          insertedIds.push(Number(resIns.lastInsertRowid));
        }
        // Auto-link newly generated challenges to all Tasks & Games enabled products so customers immediately get fresh variety
        const prodRows = db
          .prepare(`SELECT id FROM products WHERE tasks_enabled = 1 AND task_completion_price IS NOT NULL AND task_completion_price > 0`)
          .all() as Array<{ id: number }>;
        const linkStmt = db.prepare(
          `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, 0)`
        );
        for (const pr of prodRows) {
          for (const tid of insertedIds) linkStmt.run(Number(pr.id), tid);
        }
        finalReply = `${finalReply}\n\n[Saved ${insertedIds.length} validated Medium ${act.coreType.replace(/_/g, ' ')} challenges to Tasks & Games Studio.]`;
      } else if (act.actionType === 'adjust_difficulty' && act.coreType) {
        const allRows = db.prepare(`SELECT * FROM tasks_and_games`).all() as Array<Record<string, unknown>>;
        let updatedCount = 0;
        for (const r of allRows) {
          if (normalizeCoreChallengeType(String(r.task_type) as TaskGameType) !== act.coreType) continue;
          let cfg: TaskGameConfig = {};
          try {
            cfg = JSON.parse(String(r.config_json || '{}')) as TaskGameConfig;
          } catch {
            cfg = {};
          }
          cfg.difficulty = 'medium';
          if (typeof act.timeLimitSec === 'number' && act.timeLimitSec >= 0) cfg.timeLimitSec = act.timeLimitSec;
          if (typeof act.maxAttempts === 'number' && act.maxAttempts > 0) cfg.maxAttempts = act.maxAttempts;
          if (typeof act.maxMoves === 'number' && act.maxMoves > 0) cfg.maxMoves = act.maxMoves;
          db.prepare(`UPDATE tasks_and_games SET config_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
            JSON.stringify(cfg),
            Number(r.id)
          );
          updatedCount++;
        }
        finalReply = `${finalReply}\n\n[Updated difficulty/parameters across ${updatedCount} ${act.coreType.replace(/_/g, ' ')} challenge(s).]`;
      } else if (act.actionType === 'toggle_type' && act.coreType) {
        const activeFlag = act.enable ? 1 : 0;
        const allRows = db.prepare(`SELECT id, task_type FROM tasks_and_games`).all() as Array<{
          id: number;
          task_type: string;
        }>;
        let toggled = 0;
        for (const r of allRows) {
          if (normalizeCoreChallengeType(r.task_type as TaskGameType) === act.coreType) {
            db.prepare(`UPDATE tasks_and_games SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
              activeFlag,
              Number(r.id)
            );
            toggled++;
          }
        }
        finalReply = `${finalReply}\n\n[${activeFlag ? 'Enabled' : 'Disabled'} ${toggled} ${act.coreType.replace(/_/g, ' ')} challenge(s).]`;
      }
    }

    db.prepare(
      `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'user', ?, ?)`
    ).run(params.sessionId, params.messageText || 'Uploaded garment images', JSON.stringify(params.uploadedImages));

    db.prepare(
      `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
    ).run(params.sessionId, finalReply);

    db.prepare(
      `UPDATE ai_admin_sessions
       SET draft_json = ?,
           pending_action_json = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      JSON.stringify(mergedDraft),
      JSON.stringify(params.turn.proposedOrderAction || params.currentState.pendingOrderAction || null),
      params.sessionId
    );

    const updatedRow = db
      .prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`)
      .get(params.sessionId) as Record<string, unknown>;
    return hydrateAiSessionState(updatedRow);
  }

  app.post('/api/admin/ai/chat-stream', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(sessionRow.id);
    const currentState = hydrateAiSessionState(sessionRow);

    const body = (req.body || {}) as { message?: string; imageUrls?: string[] };
    const messageText = String(body.message || '').trim();
    const uploadedImages = Array.isArray(body.imageUrls)
      ? body.imageUrls.map((u) => String(u || '').trim()).filter((u) => u && isSafeLocalImage(u))
      : [];

    if (!messageText && uploadedImages.length === 0) {
      res.status(400).json({ error: 'Enter a message or attach at least one garment photo.' });
      return;
    }

    const { workingDraft, categories, availableTasks, recentOrders, gameAnalytics } = buildTurnContextAndPersistImages(
      sessionId,
      currentState,
      uploadedImages
    );

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    });

    try {
      const turn = await streamAdminAssistantTurn(
        {
          userMessage: messageText,
          uploadedImages,
          currentDraft: workingDraft,
          history: currentState.messages,
          categories,
          availableTasks,
          recentOrders,
          gameAnalytics,
        },
        {
          signal: abortController.signal,
          onMeta: (meta) => sendEvent('meta', meta),
          onReset: () => sendEvent('reset', {}),
          onDelta: (text) => sendEvent('delta', { text }),
        }
      );

      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }

      const updatedSession = await persistAssistantTurnResult({
        sessionId,
        currentState,
        workingDraft,
        messageText,
        uploadedImages,
        turn,
      });

      sendEvent('done', { session: updatedSession, metrics: turn.metrics });
      res.end();
    } catch (err) {
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const status = err instanceof GeminiConfigError ? err.status : 500;
      const errorMsg = err instanceof Error ? err.message : 'AI Assistant error.';
      sendEvent('error', { error: errorMsg, status });
      res.end();
    }
  });

  app.post('/api/admin/ai/chat', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(sessionRow.id);
    const currentState = hydrateAiSessionState(sessionRow);

    const body = (req.body || {}) as { message?: string; imageUrls?: string[] };
    const messageText = String(body.message || '').trim();
    const uploadedImages = Array.isArray(body.imageUrls)
      ? body.imageUrls.map((u) => String(u || '').trim()).filter((u) => u && isSafeLocalImage(u))
      : [];

    if (!messageText && uploadedImages.length === 0) {
      res.status(400).json({ error: 'Enter a message or attach at least one garment photo.' });
      return;
    }

    const { workingDraft, categories, availableTasks, recentOrders, gameAnalytics } = buildTurnContextAndPersistImages(
      sessionId,
      currentState,
      uploadedImages
    );

    try {
      const turn = await runAdminAssistantTurn({
        userMessage: messageText,
        uploadedImages,
        currentDraft: workingDraft,
        history: currentState.messages,
        categories,
        availableTasks,
        recentOrders,
        gameAnalytics,
      });

      const session = await persistAssistantTurnResult({
        sessionId,
        currentState,
        workingDraft,
        messageText,
        uploadedImages,
        turn,
      });
      res.json({ session });
    } catch (err) {
      if (err instanceof GeminiConfigError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI Assistant error.' });
    }
  });

  app.post('/api/admin/ai/confirm-action', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(sessionRow.id);
    if (activeOrderActionSessions.has(sessionId)) {
      res.status(409).json({ error: 'Order update is already in progress. Please wait a moment.' });
      return;
    }
    activeOrderActionSessions.add(sessionId);
    try {
      const state = hydrateAiSessionState(sessionRow);
      const body = (req.body || {}) as { confirm?: boolean };

      if (!state.pendingOrderAction) {
        res.status(400).json({ error: 'No pending order authorization action.' });
        return;
      }

      const pending = state.pendingOrderAction;
      if (!body.confirm) {
        db.prepare(
          `UPDATE ai_admin_sessions SET pending_action_json = 'null', updated_at = datetime('now') WHERE id = ?`
        ).run(sessionId);
        db.prepare(
          `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
        ).run(sessionId, `Action cancelled. Order ${pending.orderNumber} was left unchanged.`);
        const updated = db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
        res.json({ session: hydrateAiSessionState(updated) });
        return;
      }

      // Execute explicit Admin-authorized status mutation atomically so retries cannot duplicate updates
      const orderRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(pending.orderId) as Record<string, unknown> | undefined;
      if (!orderRow) {
        res.status(404).json({ error: 'Order no longer exists.' });
        return;
      }

      const nextOrderStatus = pending.proposedOrderStatus
        ? String(pending.proposedOrderStatus).trim()
        : String(orderRow.order_status);
      const nextPaymentStatus = pending.proposedPaymentStatus
        ? String(pending.proposedPaymentStatus).trim()
        : String(orderRow.payment_status);

      if (pending.proposedOrderStatus && !isManualOrderStatus(nextOrderStatus)) {
        res.status(400).json({
          error: `Proposed status "${nextOrderStatus}" is not one of the allowed manual Admin order statuses.`,
        });
        return;
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        if (pending.proposedOrderStatus) {
          const statusRes = setManualOrderStatus({
            orderId: pending.orderId,
            nextOrderStatus,
            nextPaymentStatus,
            note: `Authorized via Admin AI confirmation (${pending.reason})`,
            updatedBy: req.user!.email,
          });
          if (statusRes.error) {
            throw new Error(statusRes.error);
          }
        } else {
          db.prepare(
            `UPDATE orders SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(nextPaymentStatus, pending.orderId);
          evaluateOrderReferralReward(pending.orderId);
        }

        const parcelRow = db.prepare(`SELECT id FROM parcels WHERE order_id = ?`).get(pending.orderId) as { id: number } | undefined;
        if (parcelRow && ['Delivered', 'Shipped', 'Returned'].includes(nextOrderStatus)) {
          const mappedParcel =
            nextOrderStatus === 'Delivered'
              ? 'Delivered'
              : nextOrderStatus === 'Shipped'
                ? 'Dispatched'
                : 'Returned';
          updateParcelStatus({
            parcelId: Number(parcelRow.id),
            status: mappedParcel,
            note: `Authorized via Admin AI confirmation (${pending.reason})`,
            actorEmail: req.user!.email,
          });
        }

        logBusinessAudit({
          entityType: 'order',
          entityId: pending.orderNumber,
          action: 'admin_ai_confirmed_update',
          summary: `Admin confirmed update on ${pending.orderNumber}: status=${nextOrderStatus}, payment=${nextPaymentStatus}`,
          before: { orderStatus: pending.currentOrderStatus, paymentStatus: pending.currentPaymentStatus },
          after: { orderStatus: nextOrderStatus, paymentStatus: nextPaymentStatus },
          actorEmail: req.user!.email,
        });

        db.prepare(
          `UPDATE ai_admin_sessions SET pending_action_json = 'null', updated_at = datetime('now') WHERE id = ?`
        ).run(sessionId);
        db.prepare(
          `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
        ).run(
          sessionId,
          `Authorized & saved: Order ${pending.orderNumber} updated (Order Status: ${nextOrderStatus}, Payment Status: ${nextPaymentStatus}).`
        );
        db.exec('COMMIT;');
      } catch (txErr) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        res.status(500).json({ error: txErr instanceof Error ? txErr.message : 'Failed to update order.' });
        return;
      }

      const updated = db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
      res.json({ session: hydrateAiSessionState(updated) });
    } finally {
      activeOrderActionSessions.delete(sessionId);
    }
  });

  app.post('/api/admin/ai/publish-draft', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const sessionRow = getOrCreateAdminAiSession(req.user!.email);
    const sessionId = Number(sessionRow.id);
    if (activePublishSessions.has(sessionId)) {
      res.status(409).json({ error: 'Publish is already in progress. Please wait a moment.' });
      return;
    }
    activePublishSessions.add(sessionId);
    try {
      const state = hydrateAiSessionState(sessionRow);
      const draft = normalizeDraft({ ...state.draft, ...((req.body as { draft?: Partial<AiProductDraft> })?.draft || {}) });
      const pricingEval = evaluateSmartPricing(draft);

      if (!draft.name.trim()) {
        res.status(400).json({ error: 'Product name is required before publishing.' });
        return;
      }
      if (!draft.normalPrice || draft.normalPrice <= 0) {
        res.status(400).json({ error: 'A valid Normal Selling Price greater than ₹0 is required.' });
        return;
      }
      const tasksEnabled = Boolean(draft.tasksEnabled);
      const parsedSpecialPrice =
        draft.taskCompletionPrice !== null && draft.taskCompletionPrice !== undefined && Number(draft.taskCompletionPrice) > 0
          ? Math.round(Number(draft.taskCompletionPrice))
          : null;

      if (tasksEnabled && (parsedSpecialPrice === null || parsedSpecialPrice <= 0 || parsedSpecialPrice >= Number(draft.normalPrice))) {
        res.status(400).json({
          error: 'When Tasks & Games is enabled, enter a Special Task-Completion Price greater than ₹0 and lower than the normal selling price.',
        });
        return;
      }

      if ((pricingEval.hasMismatch || pricingEval.hasLossRisk) && !draft.pricingMismatchConfirmed) {
        res.status(400).json({
          error:
            'Smart Pricing Alert: Entered selling price differs from Cost + Profit target (or is below cost). Confirm the mismatch checkbox before publishing.',
        });
        return;
      }

      const collectionLabel = draft.department === 'Mens' ? 'ZENZE Menswear' : 'ZENZE Womenswear';
      const recentDuplicate = db
        .prepare(
          `SELECT id, product_code FROM products
           WHERE LOWER(name) = LOWER(?) AND collection_name = ? AND created_at >= datetime('now', '-20 seconds')
           LIMIT 1`
        )
        .get(draft.name.trim(), collectionLabel) as { id: number; product_code: string } | undefined;
      if (recentDuplicate) {
        res.status(409).json({
          error: `Product "${draft.name.trim()}" (${recentDuplicate.product_code}) was just published. Check the Products tab before publishing again.`,
        });
        return;
      }

    // Resolve category matching department if not explicitly selected
    let resolvedCategoryId = draft.categoryId;
    if (!resolvedCategoryId) {
      const targetParent = draft.department === 'Mens' ? 'Mens' : 'Womens';
      const catRow = db
        .prepare(`SELECT id FROM categories WHERE parent_section = ? AND is_active = 1 ORDER BY id ASC LIMIT 1`)
        .get(targetParent) as { id: number } | undefined;
      if (catRow) {
        resolvedCategoryId = Number(catRow.id);
      } else {
        const anyCat = db.prepare(`SELECT id FROM categories ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined;
        resolvedCategoryId = anyCat ? Number(anyCat.id) : 1;
      }
    }

    const slug = `${slugify(draft.name)}-${crypto.randomBytes(2).toString('hex')}`;
    const productCode = generateUniqueProductCode();
    const supplierInfo = resolveOrCreateSupplierForProduct({
      supplierId: null,
      supplierName: draft.supplierName,
      supplierContact: draft.supplierContact,
    });

    const studioViews =
      draft.generatedViews.length > 0
        ? draft.generatedViews
        : buildStudioViewsFromPhotos(draft.frontImageUrl, draft.backImageUrl, draft.name);

    const styleTags = Array.from(
      new Set([
        ...draft.styleTags,
        ...(draft.dressType ? [draft.dressType] : []),
        ...(draft.categorySuggestion ? [draft.categorySuggestion] : []),
      ])
    ).filter(Boolean);

    const taxCfg = getTaxRegistrationConfig();
    const effectiveGstRate =
      taxCfg.isGstRegistered && taxCfg.enableTaxCalculation ? taxCfg.defaultGstRate : 0;
    const computedCost = computeProductCostSummary({
      dressCost:
        draft.wholesaleCost !== null && draft.wholesaleCost !== undefined
          ? Number(draft.wholesaleCost)
          : 150,
      deliveryExpense:
        draft.deliveryCharge !== null && draft.deliveryCharge !== undefined
          ? Number(draft.deliveryCharge)
          : 50,
      packagingExpense:
        draft.packagingCharge !== null && draft.packagingCharge !== undefined
          ? Number(draft.packagingCharge)
          : 50,
      otherExpenses:
        draft.otherCharges !== null && draft.otherCharges !== undefined ? Number(draft.otherCharges) : 0,
      companyCommission:
        draft.companyProfit !== null && draft.companyProfit !== undefined
          ? Number(draft.companyProfit)
          : 50,
      gstRate: effectiveGstRate,
      gstMode: taxCfg.taxMode,
      sellingPrice: Number(draft.normalPrice),
      taskCompletionPrice: parsedSpecialPrice,
    });

    db.exec('BEGIN IMMEDIATE;');
    let productId = 0;
    try {
      const prodIns = db
        .prepare(
          `INSERT INTO products (
            slug, product_code, supplier_id, supplier_name, supplier_contact,
            name, product_type, category_id, collection_name, description,
            dress_type, seo_title, search_keywords, product_tags_json, product_highlights_json, product_caption,
            generated_views_json, tasks_enabled, task_completion_price,
            is_published, is_trending, is_new_arrival, is_best_seller, style_tags_json, estimated_stitching_days,
            approval_status, approved_by, approved_at,
            fabric_name, fabric_composition, fabric_quality, dress_material,
            neck_design, sleeve_type, fit_type, pattern,
            country_of_origin, preparation_or_stitching_time, return_policy, advance_percentage
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0, ?, ?, 'approved', ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, 'India', ?, ?, 30)`
        )
        .run(
          slug,
          productCode,
          supplierInfo.supplierId,
          supplierInfo.supplierName,
          supplierInfo.supplierContact,
          draft.name.trim(),
          draft.productType,
          resolvedCategoryId,
          draft.department === 'Mens' ? 'ZENZE Menswear' : 'ZENZE Womenswear',
          draft.description.trim() || `${draft.name}${draft.fabricName ? ` crafted with ${draft.fabricName}` : ''}.`,
          draft.dressType.trim(),
          draft.seoTitle.trim() || `${draft.name} | ZENZE`,
          draft.searchKeywords.trim(),
          JSON.stringify(draft.productTags),
          JSON.stringify(draft.productHighlights),
          draft.productCaption.trim(),
          JSON.stringify(studioViews),
          tasksEnabled ? 1 : 0,
          parsedSpecialPrice,
          draft.isPublished === false ? 0 : 1,
          JSON.stringify(styleTags),
          draft.productType === 'custom_stitching' ? 10 : 3,
          req.user!.email,
          draft.fabricName.trim() || 'Cotton Blend',
          draft.fabricComposition.trim(),
          draft.fabricQuality.trim() || 'ZENZE Verified Quality',
          draft.fabricName.trim() || 'Cotton Blend',
          draft.neckDesign.trim(),
          draft.sleeveType.trim(),
          draft.fitType.trim() || 'Modern Tailored Fit',
          draft.pattern.trim() || 'Solid / Minimalist',
          draft.productType === 'custom_stitching' ? '7–10 business days custom stitching' : 'Ships within 48 hours',
          'Standard ZENZE return policy applies.'
        );
      productId = Number(prodIns.lastInsertRowid);

      // Zero extra checkout fees so customer payable price stays exact
      db.prepare(
        `INSERT INTO product_pricing (
          product_id, dress_cost, fabric_cost, stitching_cost, design_cost, embroidery_cost, customization_cost,
          additional_material_cost, packaging_expense, delivery_expense, other_expenses, company_commission,
          gst_rate, gst_mode, gst_amount, selling_price, discount_type, discount_value, tax_type, tax_value,
          override_packaging_charge, override_delivery_charge, override_convenience_charge, override_urgent_stitching_charge
        ) VALUES (?, ?, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'none', 0, ?, ?, 0, 0, 0, 0)`
      ).run(
        productId,
        computedCost.dressCost,
        computedCost.packagingExpense,
        computedCost.deliveryExpense,
        computedCost.otherExpenses,
        computedCost.companyCommission,
        computedCost.gstRate,
        computedCost.gstMode,
        computedCost.gstAmount,
        computedCost.sellingPrice,
        effectiveGstRate > 0 ? 'percent' : 'global',
        effectiveGstRate
      );

      const allImages = Array.from(
        new Set([draft.frontImageUrl, draft.backImageUrl, ...draft.extraImages].filter((u) => u && isSafeLocalImage(u)))
      );
      const fallbackImg = '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg';
      const prodImages = allImages.length > 0 ? allImages : [fallbackImg];

      prodImages.forEach((url, idx) => {
        db.prepare(
          `INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)`
        ).run(productId, url, draft.name, idx, idx === 0 ? 1 : 0);
      });

      const colors =
        draft.colors.length > 0 ? draft.colors : [{ name: 'Signature Black', hex: '#141413' }];
      const sizes = draft.availableSizes.length > 0 ? draft.availableSizes : ['S', 'M', 'L', 'XL'];
      const stockQty = Math.max(0, Number(draft.stockPerSize ?? 10) || 10);

      colors.forEach((col, cIdx) => {
        const vIns = db
          .prepare(
            `INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, sort_order) VALUES (?, ?, ?, 0, 1, ?)`
          )
          .run(productId, col.name, col.hex || '#141413', cIdx);
        const variantId = Number(vIns.lastInsertRowid);
        prodImages.forEach((url, iIdx) => {
          db.prepare(
            `INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, ?, ?)`
          ).run(variantId, url, iIdx, iIdx === 0 ? 1 : 0);
        });
        sizes.forEach((sz) => {
          db.prepare(
            `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku) VALUES (?, ?, ?, ?, ?)`
          ).run(productId, variantId, sz, stockQty, `ZK-${productId}-${variantId}-${sz}`);
        });
      });

      // Attach linked tasks only when Tasks & Games is explicitly enabled by Admin
      if (tasksEnabled && draft.attachTaskIds.length > 0) {
        draft.attachTaskIds.forEach((taskId, tIdx) => {
          const exists = db.prepare(`SELECT id FROM tasks_and_games WHERE id = ?`).get(taskId);
          if (exists) {
            db.prepare(
              `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
            ).run(productId, taskId, tIdx);
          }
        });
      } else if (tasksEnabled && parsedSpecialPrice !== null) {
        const activeFlagships = db
          .prepare(`SELECT id FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`)
          .all() as Array<{ id: number }>;
        activeFlagships.forEach((t, tIdx) => {
          db.prepare(
            `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
          ).run(productId, Number(t.id), tIdx);
        });
      }

      logBusinessAudit({
        entityType: 'product',
        entityId: productCode,
        action: 'ai_publish',
        summary: `Published product "${draft.name}" (${productCode}) via AI Assistant at ₹${draft.normalPrice}.`,
        after: { productId, productCode, normalPrice: draft.normalPrice, taskCompletionPrice: draft.taskCompletionPrice },
        actorEmail: req.user!.email,
      });

      // Reset draft cleanly for next upload while keeping chat record
      db.prepare(
        `UPDATE ai_admin_sessions SET draft_json = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(JSON.stringify(createEmptyAiProductDraft()), sessionId);

      db.prepare(
        `INSERT INTO ai_admin_messages (session_id, role, content, image_urls_json) VALUES (?, 'assistant', ?, '[]')`
      ).run(
        sessionId,
        `Published "${draft.name}" (${productCode}) to the ${draft.department === 'Mens' ? 'Boys / Men' : 'Girls / Women'} catalog at ₹${draft.normalPrice}${
          tasksEnabled && parsedSpecialPrice ? ` (Tasks & Games Enabled · Special Price: ₹${parsedSpecialPrice})` : ' (Tasks & Games Disabled)'
        }. Ready for your next garment whenever you are!`
      );

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to publish AI product draft.' });
      return;
    }

      const createdRow = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
      const updatedSessionRow = db.prepare(`SELECT * FROM ai_admin_sessions WHERE id = ?`).get(sessionId) as Record<string, unknown>;
      res.status(201).json({
        product: hydrateProduct(createdRow, true),
        session: hydrateAiSessionState(updatedSessionRow),
      });
    } finally {
      activePublishSessions.delete(sessionId);
    }
  });

  // ==================== ADMIN TASKS & GAMES CRUD + REVIEWS ====================

  app.get('/api/admin/tasks-games', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare(`SELECT * FROM tasks_and_games ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    res.json({ tasks: rows.map(mapTaskGameRow) });
  });

  app.get('/api/admin/game-analytics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(computeGameAbandonmentAnalytics());
  });

  app.post('/api/admin/tasks-games/ai-generate', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      coreType?: CoreChallengeType;
      count?: number;
      difficulty?: ChallengeDifficulty;
      theme?: string;
      saveImmediately?: boolean;
    };
    const coreType = normalizeCoreChallengeType(body.coreType || 'word_intelligence');
    const count = Math.max(1, Math.min(25, Number(body.count || 3)));
    const difficulty: ChallengeDifficulty = 'medium';

    const result = await generateAiChallengesBatch({
      coreType,
      count,
      difficulty,
      theme: body.theme ? String(body.theme).trim() : undefined,
    });

    const createdTasks: TaskGameRecord[] = [];
    if (body.saveImmediately) {
      const ins = db.prepare(
        `INSERT INTO tasks_and_games (
          title, kind, task_type, description, instructions, verification_mode, config_json, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      );
      const prodRows = db
        .prepare(`SELECT id FROM products WHERE tasks_enabled = 1 AND task_completion_price IS NOT NULL AND task_completion_price > 0`)
        .all() as Array<{ id: number }>;
      const linkStmt = db.prepare(
        `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, 0)`
      );
      for (const c of result.challenges) {
        const resIns = ins.run(
          c.title,
          c.kind,
          c.taskType,
          c.description,
          c.instructions,
          c.verificationMode,
          JSON.stringify(c.config)
        );
        const newId = Number(resIns.lastInsertRowid);
        for (const pr of prodRows) linkStmt.run(Number(pr.id), newId);
        const row = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ?`).get(newId) as Record<string, unknown>;
        createdTasks.push(mapTaskGameRow(row));
      }
    }

    res.json({
      candidates: result.challenges,
      createdTasks,
      usedAi: result.usedAi,
      note: result.note,
    });
  });

  app.post('/api/admin/tasks-games', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const title = String(b.title || '').trim();
    const taskType = String(b.taskType || 'fashion_intelligence') as TaskGameType;
    if (!title) {
      res.status(400).json({ error: 'Task/game title is required.' });
      return;
    }
    const coreType = normalizeCoreChallengeType(taskType);
    const kind = b.kind === 'task' ? 'task' : b.kind === 'game' ? 'game' : ['social_share', 'style_opinion', 'referral_challenge'].includes(coreType) ? 'task' : 'game';
    const verificationMode =
      b.verificationMode && ['deterministic', 'ai_vision', 'admin_review'].includes(String(b.verificationMode))
        ? String(b.verificationMode)
        : coreType === 'social_share'
          ? 'ai_vision'
          : 'deterministic';

    const rawCfg = (b.config && typeof b.config === 'object' ? b.config : {}) as TaskGameConfig;
    const config: TaskGameConfig = { ...rawCfg, difficulty: 'medium' };
    const expiresAt = b.expiresAt ? String(b.expiresAt).trim() || null : null;

    const info = db
      .prepare(
        `INSERT INTO tasks_and_games (
          title, kind, task_type, description, instructions, verification_mode, config_json, is_active, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title,
        kind,
        taskType,
        String(b.description || ''),
        String(b.instructions || ''),
        verificationMode,
        JSON.stringify(config),
        b.isActive === false ? 0 : 1,
        expiresAt
      );
    const createdId = Number(info.lastInsertRowid);

    if (Array.isArray(b.assignedProductIds)) {
      const insLink = db.prepare(
        `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, 0)`
      );
      for (const pid of b.assignedProductIds) {
        if (Number(pid) > 0) insLink.run(Number(pid), createdId);
      }
    }

    const row = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ?`).get(createdId) as Record<string, unknown>;
    res.status(201).json({ task: mapTaskGameRow(row) });
  });

  app.put('/api/admin/tasks-games/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task/game not found.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const taskType = String(b.taskType ?? existing.task_type);
    const verificationMode =
      b.verificationMode && ['deterministic', 'ai_vision', 'admin_review'].includes(String(b.verificationMode))
        ? String(b.verificationMode)
        : String(existing.verification_mode);

    let nextConfigObj: TaskGameConfig = {};
    try {
      nextConfigObj =
        b.config && typeof b.config === 'object'
          ? (b.config as TaskGameConfig)
          : (JSON.parse(String(existing.config_json || '{}')) as TaskGameConfig);
    } catch {
      nextConfigObj = {};
    }
    nextConfigObj.difficulty = 'medium';
    const nextConfigJson = JSON.stringify(nextConfigObj);

    db.prepare(
      `UPDATE tasks_and_games
       SET title = ?, kind = ?, task_type = ?, description = ?, instructions = ?, verification_mode = ?,
           config_json = ?, is_active = ?, expires_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      b.title !== undefined ? String(b.title).trim() || String(existing.title) : String(existing.title),
      b.kind === 'task' ? 'task' : b.kind === 'game' ? 'game' : String(existing.kind),
      taskType,
      b.description !== undefined ? String(b.description) : String(existing.description),
      b.instructions !== undefined ? String(b.instructions) : String(existing.instructions),
      verificationMode,
      nextConfigJson,
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active),
      b.expiresAt !== undefined ? (b.expiresAt ? String(b.expiresAt) : null) : existing.expires_at,
      id
    );

    if (Array.isArray(b.assignedProductIds)) {
      db.prepare(`DELETE FROM product_tasks WHERE task_id = ?`).run(id);
      const insLink = db.prepare(
        `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, 0)`
      );
      for (const pid of b.assignedProductIds) {
        if (Number(pid) > 0) insLink.run(Number(pid), id);
      }
    }

    const row = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ?`).get(id) as Record<string, unknown>;
    res.json({ task: mapTaskGameRow(row) });
  });

  app.delete('/api/admin/tasks-games/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    db.prepare(`DELETE FROM tasks_and_games WHERE id = ?`).run(Number(req.params.id));
    res.json({ deleted: true });
  });

  app.post('/api/admin/products/:id/tasks', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
      | Record<string, unknown>
      | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const b = (req.body || {}) as {
      taskIds?: number[];
      tasksEnabled?: boolean;
      taskCompletionPrice?: number | null;
    };
    const nextTasksEnabled =
      b.tasksEnabled !== undefined ? (b.tasksEnabled ? 1 : 0) : Number(prod.tasks_enabled || 0);
    const nextPriceVal =
      b.taskCompletionPrice !== undefined
        ? b.taskCompletionPrice !== null && Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null
        : prod.task_completion_price !== null && prod.task_completion_price !== undefined
          ? Number(prod.task_completion_price)
          : null;

    if (nextTasksEnabled === 1) {
      const priceRow = db.prepare(`SELECT selling_price FROM product_pricing WHERE product_id = ?`).get(productId) as
        | { selling_price: number }
        | undefined;
      const sellingPrice = Number(priceRow?.selling_price ?? 499);
      if (nextPriceVal === null || nextPriceVal <= 0 || nextPriceVal >= sellingPrice) {
        res.status(400).json({
          error: 'When Tasks & Games is enabled, enter a Special Price greater than ₹0 and lower than the normal selling price.',
        });
        return;
      }
    }

    if (b.tasksEnabled !== undefined || b.taskCompletionPrice !== undefined) {
      db.prepare(`UPDATE products SET tasks_enabled = ?, task_completion_price = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextTasksEnabled,
        nextPriceVal,
        productId
      );
    }
    if (Array.isArray(b.taskIds)) {
      db.prepare(`DELETE FROM product_tasks WHERE product_id = ?`).run(productId);
      const ins = db.prepare(
        `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
      );
      b.taskIds.forEach((tid, idx) => {
        if (Number(tid) > 0) ins.run(productId, Number(tid), idx);
      });
    } else if (nextTasksEnabled === 1) {
      const existingLinked = db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM product_tasks pt
           JOIN tasks_and_games tg ON tg.id = pt.task_id
           WHERE pt.product_id = ? AND tg.is_active = 1`
        )
        .get(productId) as { cnt: number };
      if (Number(existingLinked?.cnt ?? 0) === 0) {
        const activeFlagships = db
          .prepare(`SELECT id FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`)
          .all() as Array<{ id: number }>;
        const ins = db.prepare(
          `INSERT OR IGNORE INTO product_tasks (product_id, task_id, is_required, display_order) VALUES (?, ?, 1, ?)`
        );
        activeFlagships.forEach((t, idx) => {
          ins.run(productId, Number(t.id), idx);
        });
      }
    }
    const updatedProd = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
    res.json({ product: hydrateProduct(updatedProd, true) });
  });

  app.get('/api/admin/task-submissions', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const productRows = db
      .prepare(
        `SELECT s.*, p.name AS product_name, tg.title AS task_title, tg.task_type AS task_type,
                u.email AS customer_email, u.name AS customer_name,
                sci.started_at AS instance_started_at, sci.completed_at AS instance_completed_at,
                sci.completion_duration_sec AS instance_duration_sec, sci.attempts_used AS instance_attempts_used
         FROM customer_task_submissions s
         JOIN products p ON p.id = s.product_id
         JOIN tasks_and_games tg ON tg.id = s.task_id
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN session_challenge_instances sci
           ON sci.session_key = s.session_key AND sci.product_id = s.product_id AND sci.task_id = s.task_id
         ORDER BY CASE WHEN s.status = 'Admin Review' THEN 0 ELSE 1 END, s.updated_at DESC
         LIMIT 120`
      )
      .all() as Array<Record<string, unknown>>;

    const tailorRows = db
      .prepare(
        `SELECT s.*, td.id AS product_id, td.title AS product_name, tg.title AS task_title, tg.task_type AS task_type,
                u.email AS customer_email, u.name AS customer_name,
                tdi.started_at AS instance_started_at, tdi.completed_at AS instance_completed_at,
                tdi.completion_duration_sec AS instance_duration_sec, tdi.attempts_used AS instance_attempts_used
         FROM tailor_design_task_submissions s
         JOIN tailor_designs td ON td.id = s.tailor_design_id
         JOIN tasks_and_games tg ON tg.id = s.task_id
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN tailor_design_challenge_instances tdi
           ON tdi.session_key = s.session_key AND tdi.tailor_design_id = s.tailor_design_id AND tdi.task_id = s.task_id
         ORDER BY CASE WHEN s.status = 'Admin Review' THEN 0 ELSE 1 END, s.updated_at DESC
         LIMIT 60`
      )
      .all() as Array<Record<string, unknown>>;

    const mapSubmissionRow = (
      r: Record<string, unknown>,
      targetType: 'product' | 'tailor_design'
    ): AdminTaskSubmissionRecord => ({
      id: Number(r.id),
      targetType,
      sessionKey: String(r.session_key),
      productId: Number(r.product_id ?? r.tailor_design_id),
      productName: String(r.product_name),
      taskId: Number(r.task_id),
      taskTitle: String(r.task_title),
      taskType: String(r.task_type) as TaskGameType,
      userId: r.user_id ? Number(r.user_id) : null,
      customerEmail: String(r.customer_email || 'Guest Visitor'),
      customerName: String(r.customer_name || 'Customer'),
      status: String(r.status) as TaskSubmissionStatus,
      submittedAnswer: String(r.submitted_answer || ''),
      proofImageUrl: String(r.proof_image_url || ''),
      aiVerdictJson: String(r.ai_verdict_json || '{}'),
      aiConfidence: r.ai_confidence !== null && r.ai_confidence !== undefined ? Number(r.ai_confidence) : null,
      aiVerificationNotes: String(r.ai_verification_notes || ''),
      adminReviewNotes: String(r.admin_review_notes || ''),
      startedAt: r.instance_started_at ? String(r.instance_started_at) : null,
      completedAt: r.instance_completed_at ? String(r.instance_completed_at) : null,
      completionDurationSec:
        r.instance_duration_sec !== null && r.instance_duration_sec !== undefined
          ? Number(r.instance_duration_sec)
          : null,
      attemptsUsed: Number(r.instance_attempts_used || 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    });

    const submissions = [
      ...productRows.map((r) => mapSubmissionRow(r, 'product')),
      ...tailorRows.map((r) => mapSubmissionRow(r, 'tailor_design')),
    ]
      .sort((a, b) => {
        const aPri = a.status === 'Admin Review' ? 0 : 1;
        const bPri = b.status === 'Admin Review' ? 0 : 1;
        if (aPri !== bPri) return aPri - bPri;
        return String(b.updatedAt).localeCompare(String(a.updatedAt));
      })
      .slice(0, 150);

    res.json({ submissions });
  });

  app.post('/api/admin/task-submissions/:id/review', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const body = (req.body || {}) as { status?: string; notes?: string; targetType?: 'product' | 'tailor_design' };
    const nextStatus = body.status === 'Rejected' ? 'Rejected' : 'Approved';
    const notes = String(body.notes || '').trim();
    const isTailorDesign = body.targetType === 'tailor_design';

    if (isTailorDesign) {
      const sub = db.prepare(`SELECT * FROM tailor_design_task_submissions WHERE id = ?`).get(id) as
        | Record<string, unknown>
        | undefined;
      if (!sub) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }

      db.prepare(
        `UPDATE tailor_design_task_submissions
         SET status = ?, admin_review_notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, notes, id);

      if (nextStatus === 'Approved') {
        db.prepare(
          `UPDATE tailor_design_challenge_instances
           SET completed_at = COALESCE(completed_at, datetime('now')),
               updated_at = datetime('now')
           WHERE session_key = ? AND tailor_design_id = ? AND task_id = ?`
        ).run(String(sub.session_key), Number(sub.tailor_design_id), Number(sub.task_id));
      }

      const designRow = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(Number(sub.tailor_design_id)) as
        | Record<string, unknown>
        | undefined;
      if (designRow) {
        buildTailorDesignTaskSessionResponse({
          designRow,
          sessionKey: String(sub.session_key),
          userId: sub.user_id ? Number(sub.user_id) : null,
        });
      }

      res.json({ updated: true, status: nextStatus, targetType: 'tailor_design' });
      return;
    }

    const sub = db.prepare(`SELECT * FROM customer_task_submissions WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    db.prepare(
      `UPDATE customer_task_submissions
       SET status = ?, admin_review_notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, notes, id);

    if (nextStatus === 'Approved') {
      db.prepare(
        `UPDATE session_challenge_instances
         SET completed_at = COALESCE(completed_at, datetime('now')),
             updated_at = datetime('now')
         WHERE session_key = ? AND product_id = ? AND task_id = ?`
      ).run(String(sub.session_key), Number(sub.product_id), Number(sub.task_id));
    }

    // Recompute unlock status for this customer session
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(sub.product_id)) as
      | Record<string, unknown>
      | undefined;
    if (prod) {
      buildCustomerTaskSessionResponse({
        productRow: prod,
        sessionKey: String(sub.session_key),
        userId: sub.user_id ? Number(sub.user_id) : null,
      });
    }

    res.json({ updated: true, status: nextStatus, targetType: 'product' });
  });

  // ==================== CUSTOMER TASKS, GAMES & SPECIAL UNLOCK ====================

  app.get('/api/challenges/hub', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const headerKey = req.headers['x-zenze-task-session'];
    const sessionKey =
      (typeof req.query.sessionKey === 'string' && req.query.sessionKey.trim()) ||
      (typeof headerKey === 'string' && headerKey.trim()) ||
      `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

    if (req.user?.id) {
      bindGuestTaskSessionToUser(sessionKey, req.user.id);
    }

    const activeTaskRows = db
      .prepare(`SELECT * FROM tasks_and_games WHERE is_active = 1 ORDER BY id ASC`)
      .all() as Array<Record<string, unknown>>;

    const challenges: ChallengeHubChallengeItem[] = activeTaskRows
      .map(mapTaskGameRow)
      .filter((t) => t.isActive && !isTaskExpired(t.expiresAt))
      .map((t) => {
        const coreType = normalizeCoreChallengeType(t.taskType);
        const defaults = getDefaultDifficultyAndTiming(coreType, t.config);
        return {
          id: t.id,
          title: t.title,
          kind: t.kind,
          taskType: t.taskType,
          coreType,
          description: t.description,
          instructions: t.instructions,
          difficulty: 'medium',
          estimatedTimeSec: Number(t.config.estimatedTimeSec || defaults.estimatedTimeSec || 65),
          verificationMode: t.verificationMode,
        };
      });

    const eligibleCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM products
         WHERE is_published = 1 AND tasks_enabled = 1 AND task_completion_price IS NOT NULL AND task_completion_price > 0`
      )
      .get() as { cnt: number };

    const sessionQuery = req.user?.id
      ? db
          .prepare(
            `SELECT DISTINCT cts.product_id
             FROM customer_task_sessions cts
             JOIN products p ON p.id = cts.product_id
             WHERE (cts.user_id = ? OR cts.session_key = ?)
               AND p.is_published = 1
               AND p.tasks_enabled = 1
               AND p.task_completion_price IS NOT NULL
               AND p.task_completion_price > 0
             ORDER BY cts.updated_at DESC
             LIMIT 24`
          )
          .all(req.user.id, sessionKey)
      : db
          .prepare(
            `SELECT DISTINCT cts.product_id
             FROM customer_task_sessions cts
             JOIN products p ON p.id = cts.product_id
             WHERE cts.session_key = ?
               AND p.is_published = 1
               AND p.tasks_enabled = 1
               AND p.task_completion_price IS NOT NULL
               AND p.task_completion_price > 0
             ORDER BY cts.updated_at DESC
             LIMIT 24`
          )
          .all(sessionKey);

    const activeSessions: ChallengeHubSessionSummary[] = [];
    for (const sRow of sessionQuery as Array<{ product_id: number }>) {
      const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(sRow.product_id)) as
        | Record<string, unknown>
        | undefined;
      if (!prod) continue;
      const cat = db
        .prepare(`SELECT parent_section FROM categories WHERE id = ?`)
        .get(Number(prod.category_id)) as { parent_section: string } | undefined;
      const sess = buildCustomerTaskSessionResponse({
        productRow: prod,
        sessionKey,
        userId: req.user?.id ?? null,
      });
      if (!sess.hasSpecialOffer) continue;
      const pendingCount = sess.tasks.filter(
        (t) => t.status !== 'Approved' && t.status !== 'Rejected'
      ).length;
      const sessMeta = db
        .prepare(`SELECT updated_at FROM customer_task_sessions WHERE session_key = ? AND product_id = ?`)
        .get(sess.sessionKey, Number(prod.id)) as { updated_at?: string } | undefined;

      activeSessions.push({
        productId: sess.productId,
        productSlug: String(sess.productSlug || prod.slug || ''),
        productName: sess.productName,
        productImageUrl: String(sess.productImageUrl || ''),
        departmentGender: resolveDepartmentGender(cat?.parent_section),
        normalPrice: sess.normalPrice,
        specialPrice: sess.specialPrice,
        totalRequired: sess.totalRequired,
        approvedCount: sess.approvedCount,
        pendingCount,
        unlockedSpecialPrice: sess.unlockedSpecialPrice,
        sessionKey: sess.sessionKey,
        updatedAt: String(sessMeta?.updated_at || ''),
      });
    }

    const totalApprovedAcrossProducts = activeSessions.reduce((sum, s) => sum + s.approvedCount, 0);
    const unlockedProductsCount = activeSessions.filter((s) => s.unlockedSpecialPrice).length;

    const payload: ChallengeHubData = {
      sessionKey,
      challenges,
      activeSessions,
      eligibleProductsCount: Number(eligibleCountRow?.cnt ?? 0),
      totalApprovedAcrossProducts,
      unlockedProductsCount,
    };
    res.json(payload);
  });

  app.get('/api/products/:slug/tasks', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const prod = db
      .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
      .get(String(req.params.slug || '')) as Record<string, unknown> | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const headerKey = req.headers['x-zenze-task-session'];
    const sessionKey =
      (typeof req.query.sessionKey === 'string' && req.query.sessionKey.trim()) ||
      (typeof headerKey === 'string' && headerKey.trim()) ||
      `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

    if (req.user?.id) {
      bindGuestTaskSessionToUser(sessionKey, req.user.id);
    }

    const session = buildCustomerTaskSessionResponse({
      productRow: prod,
      sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ session });
  });

  type ChallengeTargetContext = {
    targetType: 'product' | 'tailor_design';
    entityId: number;
    entityRow: Record<string, unknown>;
    referralScopeId: number;
    instanceTable: 'session_challenge_instances' | 'tailor_design_challenge_instances';
    submissionTable: 'customer_task_submissions' | 'tailor_design_task_submissions';
    idColumn: 'product_id' | 'tailor_design_id';
    buildSession: (sessionKey: string, userId: number | null) => CustomerProductTaskSession;
  };

  const handleChallengeStart = (ctx: ChallengeTargetContext, req: AuthenticatedRequest, res: Response) => {
    if (!Boolean(ctx.entityRow.tasks_enabled)) {
      res.status(403).json({
        error:
          ctx.targetType === 'tailor_design'
            ? 'ZENZE UNLOCK is disabled for this tailor design.'
            : 'ZENZE UNLOCK is disabled for this product.',
      });
      return;
    }
    const taskId = Number(req.params.taskId);
    const body = (req.body || {}) as { sessionKey?: string };
    const sessionKey = String(body.sessionKey || req.headers['x-zenze-task-session'] || '').trim();
    if (!sessionKey) {
      res.status(400).json({ error: 'Task sessionKey is required.' });
      return;
    }

    db.prepare(
      `INSERT INTO ${ctx.submissionTable} (session_key, ${ctx.idColumn}, task_id, user_id, status)
       VALUES (?, ?, ?, ?, 'In Progress')
       ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
         status = CASE WHEN ${ctx.submissionTable}.status IN ('Not Started', 'Rejected') THEN 'In Progress' ELSE ${ctx.submissionTable}.status END,
         user_id = COALESCE(${ctx.submissionTable}.user_id, excluded.user_id),
         updated_at = datetime('now')`
    ).run(sessionKey, ctx.entityId, taskId, req.user?.id ?? null);

    // Build session first to guarantee instance row exists, then stamp started_at
    ctx.buildSession(sessionKey, req.user?.id ?? null);

    db.prepare(
      `UPDATE ${ctx.instanceTable}
       SET started_at = COALESCE(started_at, datetime('now')),
           updated_at = datetime('now')
       WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`
    ).run(sessionKey, ctx.entityId, taskId);

    const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
    res.json({ session });
  };

  const handleChallengeAction = (ctx: ChallengeTargetContext, req: AuthenticatedRequest, res: Response) => {
    if (!Boolean(ctx.entityRow.tasks_enabled)) {
      res.status(403).json({
        error:
          ctx.targetType === 'tailor_design'
            ? 'ZENZE UNLOCK is disabled for this tailor design.'
            : 'ZENZE UNLOCK is disabled for this product.',
      });
      return;
    }
    const taskId = Number(req.params.taskId);
    const taskRow = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ? AND is_active = 1`).get(taskId) as
      | Record<string, unknown>
      | undefined;
    if (!taskRow) {
      res.status(404).json({ error: 'Challenge is no longer active.' });
      return;
    }
    const task = mapTaskGameRow(taskRow);
    const body = (req.body || {}) as {
      sessionKey?: string;
      action?: 'flip' | 'pick_round' | 'hint' | 'reset_challenge' | 'save_board';
      index?: number;
      chosenIndex?: number;
      moves?: number[];
    };
    const sessionKey = String(body.sessionKey || req.headers['x-zenze-task-session'] || '').trim();
    if (!sessionKey) {
      res.status(400).json({ error: 'Task sessionKey is required.' });
      return;
    }

    if (body.action === 'reset_challenge') {
      db.prepare(`DELETE FROM ${ctx.instanceTable} WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`).run(
        sessionKey,
        ctx.entityId,
        taskId
      );
      db.prepare(
        `INSERT INTO ${ctx.submissionTable} (session_key, ${ctx.idColumn}, task_id, user_id, status, ai_verification_notes)
         VALUES (?, ?, ?, ?, 'In Progress', '')
         ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
           status = CASE WHEN ${ctx.submissionTable}.status = 'Approved' THEN 'Approved' ELSE 'In Progress' END,
           ai_verification_notes = CASE WHEN ${ctx.submissionTable}.status = 'Approved' THEN ${ctx.submissionTable}.ai_verification_notes ELSE '' END,
           updated_at = datetime('now')`
      ).run(sessionKey, ctx.entityId, taskId, req.user?.id ?? null);
      ctx.buildSession(sessionKey, req.user?.id ?? null);
      db.prepare(
        `UPDATE ${ctx.instanceTable} SET started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now')
         WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`
      ).run(sessionKey, ctx.entityId, taskId);
      const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
      res.json({ reset: true, session });
      return;
    }

    // Ensure instance exists
    ctx.buildSession(sessionKey, req.user?.id ?? null);
    const inst = db
      .prepare(`SELECT * FROM ${ctx.instanceTable} WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`)
      .get(sessionKey, ctx.entityId, taskId) as Record<string, unknown> | undefined;
    if (!inst) {
      res.status(404).json({ error: 'Challenge session could not be initialized.' });
      return;
    }

    const coreType = normalizeCoreChallengeType(task.taskType);
    const timing = getDefaultDifficultyAndTiming(coreType, task.config);
    const minCompletionSec = Number(inst.min_completion_sec ?? timing.minCompletionSec);
    const sol = JSON.parse(String(inst.solution_json || '{}')) as Record<string, unknown>;
    const runtime = JSON.parse(String(inst.runtime_state_json || '{}')) as Record<string, unknown>;

    if (body.action === 'hint') {
      const currRound = Math.max(1, Number(runtime.currentRound || 1));
      const hintsByRound = ((runtime.hintsByRound as Record<string, string[]>) || {}) as Record<string, string[]>;
      const revealed = Array.isArray(hintsByRound[String(currRound)]) ? [...hintsByRound[String(currRound)]] : [];

      if (coreType === 'word_intelligence') {
        const rounds = Array.isArray(sol.rounds) ? (sol.rounds as Array<{ hint?: string; firstLastHint?: string }>) : [];
        const active = rounds[currRound - 1];
        if (active) {
          if (revealed.length === 0 && active.hint) revealed.push(String(active.hint));
          else if (revealed.length === 1 && active.firstLastHint) revealed.push(String(active.firstLastHint));
        }
      } else if (coreType === 'fashion_intelligence' || coreType === 'number_intelligence') {
        const rounds = Array.isArray(sol.rounds) ? (sol.rounds as Array<{ hint?: string }>) : [];
        const active = rounds[currRound - 1];
        if (active?.hint && revealed.length === 0) revealed.push(String(active.hint));
      }

      hintsByRound[String(currRound)] = revealed;
      runtime.hintsByRound = hintsByRound;
      db.prepare(
        `UPDATE ${ctx.instanceTable}
         SET runtime_state_json = ?, started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now')
         WHERE id = ?`
      ).run(JSON.stringify(runtime), Number(inst.id));

      const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
      res.json({ hintsRevealed: revealed, session });
      return;
    }

    if (body.action === 'save_board' && coreType === 'image_reconstruction') {
      const moves = Array.isArray(body.moves) ? body.moves.map(Number) : [];
      const initialBoard = Array.isArray(sol.initialBoard) ? sol.initialBoard.map(Number) : [];
      const gridSize = Number(sol.gridSize || 4);
      const maxMoves = Number(sol.maxMoves || 140);
      if (moves.length > maxMoves) {
        res.status(400).json({ error: `Move limit (${maxMoves}) reached. Reset to generate a fresh puzzle.` });
        return;
      }
      const check = replaySlidingPuzzleMoves(initialBoard, moves, gridSize);
      if (!check.valid || !check.finalBoard) {
        res.status(400).json({ error: check.reason || 'Invalid tile move sequence.' });
        return;
      }
      runtime.currentBoard = check.finalBoard;
      runtime.movesHistory = moves;
      db.prepare(
        `UPDATE ${ctx.instanceTable}
         SET runtime_state_json = ?, started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now')
         WHERE id = ?`
      ).run(JSON.stringify(runtime), Number(inst.id));
      db.prepare(
        `INSERT INTO ${ctx.submissionTable} (session_key, ${ctx.idColumn}, task_id, user_id, status)
         VALUES (?, ?, ?, ?, 'In Progress')
         ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
           status = CASE WHEN ${ctx.submissionTable}.status = 'Not Started' THEN 'In Progress' ELSE ${ctx.submissionTable}.status END,
           user_id = COALESCE(${ctx.submissionTable}.user_id, excluded.user_id),
           updated_at = datetime('now')`
      ).run(sessionKey, ctx.entityId, taskId, req.user?.id ?? null);
      res.json({ saved: true, movesCount: moves.length, solved: check.solved });
      return;
    }

    if (body.action === 'flip' && coreType === 'memory_intelligence') {
      const idx = Number(body.index);
      const deck = Array.isArray(sol.deck)
        ? (sol.deck as Array<{
            index: number;
            pairId: string;
            label: string;
            subtitle: string;
            imageUrl: string;
            toneHex: string;
          }>)
        : [];
      const totalPairs = Math.max(1, Number(sol.totalPairs || Math.floor(deck.length / 2) || 10));
      if (!Number.isInteger(idx) || idx < 0 || idx >= deck.length) {
        res.status(400).json({ error: 'Invalid card index.' });
        return;
      }
      const maxMoves = Number(sol.maxMoves || 30);
      const matchedIndices = Array.isArray(runtime.matchedIndices) ? (runtime.matchedIndices as number[]) : [];
      const matchedPairIds = Array.isArray(runtime.matchedPairIds) ? (runtime.matchedPairIds as string[]) : [];
      const openIndices = Array.isArray(runtime.openIndices) ? (runtime.openIndices as number[]) : [];
      let movesUsed = Number(runtime.movesUsed || 0);

      if (matchedIndices.includes(idx) || openIndices.includes(idx)) {
        res.status(400).json({ error: 'Select an unmatched hidden card.' });
        return;
      }

      if (movesUsed >= maxMoves && matchedPairIds.length < totalPairs) {
        res.status(400).json({ error: 'Move allowance exhausted. Resetting gives a fresh board.' });
        return;
      }

      if (!inst.started_at) {
        db.prepare(
          `UPDATE ${ctx.instanceTable} SET started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
        ).run(Number(inst.id));
        inst.started_at = new Date().toISOString();
      }

      const card = deck[idx];
      if (openIndices.length === 0) {
        runtime.openIndices = [idx];
        db.prepare(
          `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(runtime), Number(inst.id));
        res.json({
          phase: 'first',
          card,
          movesUsed,
          maxMoves,
          matchedPairs: matchedPairIds.length,
          totalPairs,
          isMatch: false,
          gameWon: false,
          gameOver: false,
        });
        return;
      }

      const firstIdx = openIndices[0];
      const firstCard = deck[firstIdx];
      movesUsed += 1;
      const isMatch = Boolean(firstCard && firstCard.pairId === card.pairId);
      if (isMatch) {
        matchedIndices.push(firstIdx, idx);
        if (!matchedPairIds.includes(card.pairId)) matchedPairIds.push(card.pairId);
      }

      const allPairsMatched = matchedPairIds.length >= totalPairs;
      const elapsedSec = computeElapsedSec(inst.started_at);
      const tooFast = allPairsMatched && elapsedSec < minCompletionSec;
      const gameWon = allPairsMatched && !tooFast;
      const gameOver = !allPairsMatched && movesUsed >= maxMoves;

      runtime.openIndices = [];
      runtime.movesUsed = movesUsed;
      runtime.matchedIndices = matchedIndices;
      runtime.matchedPairIds = matchedPairIds;

      db.prepare(
        `UPDATE ${ctx.instanceTable}
         SET runtime_state_json = ?,
             completed_at = CASE WHEN ? = 1 THEN COALESCE(completed_at, datetime('now')) ELSE completed_at END,
             completion_duration_sec = CASE WHEN ? = 1 THEN ? ELSE completion_duration_sec END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(JSON.stringify(runtime), gameWon ? 1 : 0, gameWon ? 1 : 0, elapsedSec, Number(inst.id));

      if (gameWon) {
        db.prepare(
          `INSERT INTO ${ctx.submissionTable} (
            session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'Approved', ?, ?)
          ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
            status = 'Approved',
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(
          sessionKey,
          ctx.entityId,
          taskId,
          req.user?.id ?? null,
          `${totalPairs}/${totalPairs} pairs in ${movesUsed} moves (${elapsedSec}s)`,
          `Memory matrix solved in ${movesUsed} moves.`
        );
      } else if (gameOver) {
        db.prepare(
          `INSERT INTO ${ctx.submissionTable} (
            session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'Rejected', ?, ?)
          ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
            status = 'Rejected',
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(
          sessionKey,
          ctx.entityId,
          taskId,
          req.user?.id ?? null,
          `${matchedPairIds.length}/${totalPairs} pairs in ${movesUsed} moves`,
          `Move limit reached (${movesUsed}/${maxMoves}). Reset board to try a fresh arrangement.`
        );
      } else {
        db.prepare(
          `INSERT INTO ${ctx.submissionTable} (
            session_key, ${ctx.idColumn}, task_id, user_id, status, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'In Progress', ?)
          ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
            status = CASE WHEN ${ctx.submissionTable}.status = 'Not Started' THEN 'In Progress' ELSE ${ctx.submissionTable}.status END,
            ai_verification_notes = CASE WHEN ? != '' THEN ? ELSE ${ctx.submissionTable}.ai_verification_notes END,
            updated_at = datetime('now')`
        ).run(
          sessionKey,
          ctx.entityId,
          taskId,
          req.user?.id ?? null,
          tooFast ? `Completed suspiciously fast (${elapsedSec}s). Play again to verify.` : '',
          tooFast ? `Completed suspiciously fast (${elapsedSec}s). Play again to verify.` : '',
          tooFast ? `Completed suspiciously fast (${elapsedSec}s). Play again to verify.` : ''
        );
      }

      const session =
        gameWon || gameOver || tooFast
          ? ctx.buildSession(sessionKey, req.user?.id ?? null)
          : undefined;

      res.json({
        phase: 'second',
        firstIndex: firstIdx,
        card,
        movesUsed,
        maxMoves,
        matchedPairs: matchedPairIds.length,
        totalPairs,
        isMatch,
        gameWon,
        gameOver,
        tooFast,
        session,
      });
      return;
    }

    if (body.action === 'pick_round' && coreType === 'colour_precision') {
      const rounds = Array.isArray(sol.rounds)
        ? (sol.rounds as Array<{
            roundNumber: number;
            targetHex: string;
            targetDescriptor: string;
            correctIndex: number;
            swatches: unknown[];
          }>)
        : [];
      const currRound = Math.max(1, Number(runtime.currentRound || 1));
      const activeRound = rounds[currRound - 1];
      if (!activeRound) {
        res.status(400).json({ error: 'Colour calibration session already finished.' });
        return;
      }

      if (!inst.started_at) {
        db.prepare(
          `UPDATE ${ctx.instanceTable} SET started_at = COALESCE(started_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
        ).run(Number(inst.id));
        inst.started_at = new Date().toISOString();
      }

      const chosenIndex = Number(body.chosenIndex);
      if (!Number.isInteger(chosenIndex) || chosenIndex < 0 || chosenIndex >= activeRound.swatches.length) {
        res.status(400).json({ error: 'Select one colour swatch.' });
        return;
      }

      const timeLimitSec = Number(inst.time_limit_sec || 0);
      const elapsedSec = computeElapsedSec(inst.started_at);
      if (timeLimitSec > 0 && elapsedSec > timeLimitSec + 10) {
        db.prepare(
          `UPDATE ${ctx.submissionTable} SET status = 'Rejected', ai_verification_notes = 'Time limit exceeded. Reset to calibrate a fresh palette.', updated_at = datetime('now')
           WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`
        ).run(sessionKey, ctx.entityId, taskId);
        const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
        res.json({ correct: false, timedOut: true, attemptsRemaining: 0, completedAll: false, session });
        return;
      }

      const isCorrect = chosenIndex === activeRound.correctIndex;
      let attemptsUsed = Number(inst.attempts_used || 0);
      const maxAttempts = Number(inst.max_attempts || 4);

      if (!isCorrect) {
        attemptsUsed += 1;
        const exhausted = attemptsUsed >= maxAttempts;
        db.prepare(`UPDATE ${ctx.instanceTable} SET attempts_used = ?, updated_at = datetime('now') WHERE id = ?`).run(
          attemptsUsed,
          Number(inst.id)
        );
        if (exhausted) {
          db.prepare(
            `INSERT INTO ${ctx.submissionTable} (
              session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer, ai_verification_notes
            ) VALUES (?, ?, ?, ?, 'Rejected', ?, ?)
            ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
              status = 'Rejected',
              ai_verification_notes = excluded.ai_verification_notes,
              updated_at = datetime('now')`
          ).run(
            sessionKey,
            ctx.entityId,
            taskId,
            req.user?.id ?? null,
            `Round ${currRound}/${rounds.length}`,
            'Attempt allowance reached. Tap Reset Challenge to try a fresh colour set.'
          );
        }
        const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
        res.json({
          correct: false,
          exhausted,
          attemptsUsed,
          attemptsRemaining: Math.max(0, maxAttempts - attemptsUsed),
          completedAll: false,
          session,
        });
        return;
      }

      const finishedAllRounds = currRound >= rounds.length;
      const tooFast = finishedAllRounds && elapsedSec < minCompletionSec;
      const completedAll = finishedAllRounds && !tooFast;
      runtime.currentRound = finishedAllRounds ? currRound : currRound + 1;

      db.prepare(
        `UPDATE ${ctx.instanceTable}
         SET runtime_state_json = ?,
             completed_at = CASE WHEN ? = 1 THEN COALESCE(completed_at, datetime('now')) ELSE completed_at END,
             completion_duration_sec = CASE WHEN ? = 1 THEN ? ELSE completion_duration_sec END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(JSON.stringify(runtime), completedAll ? 1 : 0, completedAll ? 1 : 0, elapsedSec, Number(inst.id));

      if (completedAll) {
        db.prepare(
          `INSERT INTO ${ctx.submissionTable} (
            session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'Approved', ?, ?)
          ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
            status = 'Approved',
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(
          sessionKey,
          ctx.entityId,
          taskId,
          req.user?.id ?? null,
          `${rounds.length}/${rounds.length} rounds calibrated (${elapsedSec}s)`,
          'All colour precision rounds matched.'
        );
      } else {
        db.prepare(
          `INSERT INTO ${ctx.submissionTable} (
            session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer, ai_verification_notes
          ) VALUES (?, ?, ?, ?, 'In Progress', ?, ?)
          ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
            status = CASE WHEN ${ctx.submissionTable}.status = 'Approved' THEN 'Approved' ELSE 'In Progress' END,
            submitted_answer = excluded.submitted_answer,
            ai_verification_notes = excluded.ai_verification_notes,
            updated_at = datetime('now')`
        ).run(
          sessionKey,
          ctx.entityId,
          taskId,
          req.user?.id ?? null,
          `Round ${currRound}/${rounds.length}`,
          tooFast
            ? `Completed in ${elapsedSec}s — please match carefully (minimum ${minCompletionSec}s verification threshold).`
            : `Round ${currRound}/${rounds.length} matched.`
        );
      }

      const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
      res.json({
        correct: true,
        attemptsUsed,
        attemptsRemaining: Math.max(0, maxAttempts - attemptsUsed),
        completedAll,
        tooFast,
        session,
      });
      return;
    }

    res.status(400).json({ error: 'Unsupported challenge action.' });
  };

  app.post('/api/products/:slug/tasks/:taskId/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const prod = db
      .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
      .get(String(req.params.slug || '')) as Record<string, unknown> | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    handleChallengeStart(
      {
        targetType: 'product',
        entityId: Number(prod.id),
        entityRow: prod,
        referralScopeId: Number(prod.id),
        instanceTable: 'session_challenge_instances',
        submissionTable: 'customer_task_submissions',
        idColumn: 'product_id',
        buildSession: (sKey, uid) => buildCustomerTaskSessionResponse({ productRow: prod, sessionKey: sKey, userId: uid }),
      },
      req,
      res
    );
  });

  app.post('/api/products/:slug/tasks/:taskId/action', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const prod = db
      .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
      .get(String(req.params.slug || '')) as Record<string, unknown> | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    handleChallengeAction(
      {
        targetType: 'product',
        entityId: Number(prod.id),
        entityRow: prod,
        referralScopeId: Number(prod.id),
        instanceTable: 'session_challenge_instances',
        submissionTable: 'customer_task_submissions',
        idColumn: 'product_id',
        buildSession: (sKey, uid) => buildCustomerTaskSessionResponse({ productRow: prod, sessionKey: sKey, userId: uid }),
      },
      req,
      res
    );
  });

  app.post('/api/products/tasks/upload-proof', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const { dataUrl, fileName } = (req.body || {}) as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Proof image is required.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP proof screenshots are allowed.' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'Proof image exceeds 8MB limit.' });
      return;
    }
    const safePrefix =
      String(fileName || 'proof')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 16) || 'proof';
    const targetName = `${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_ROOT, targetName);
    if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    fs.writeFileSync(resolvedPath, buffer);
    res.status(201).json({ url: `/uploads/${targetName}` });
  });

  const handleChallengeSubmit = async (
    ctx: ChallengeTargetContext,
    req: AuthenticatedRequest,
    res: Response
  ) => {
    if (!Boolean(ctx.entityRow.tasks_enabled)) {
      res.status(403).json({
        error:
          ctx.targetType === 'tailor_design'
            ? 'ZENZE UNLOCK is disabled for this tailor design.'
            : 'ZENZE UNLOCK is disabled for this product.',
      });
      return;
    }
    const taskId = Number(req.params.taskId);
    const taskRow = db.prepare(`SELECT * FROM tasks_and_games WHERE id = ? AND is_active = 1`).get(taskId) as
      | Record<string, unknown>
      | undefined;
    if (!taskRow) {
      res.status(404).json({ error: 'Challenge is no longer active.' });
      return;
    }
    const task = mapTaskGameRow(taskRow);
    if (isTaskExpired(task.expiresAt)) {
      res.status(400).json({ error: 'This challenge has expired.' });
      return;
    }

    const body = (req.body || {}) as {
      sessionKey?: string;
      answer?: string;
      selectedOptionIndex?: number;
      selectedOptionId?: string;
      opinionNote?: string;
      moves?: number[];
      proofImageUrl?: string;
    };
    const sessionKey = String(body.sessionKey || req.headers['x-zenze-task-session'] || '').trim();
    if (!sessionKey) {
      res.status(400).json({ error: 'Valid task sessionKey is required.' });
      return;
    }

    ctx.buildSession(sessionKey, req.user?.id ?? null);

    const inst = db
      .prepare(`SELECT * FROM ${ctx.instanceTable} WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`)
      .get(sessionKey, ctx.entityId, taskId) as Record<string, unknown> | undefined;
    if (!inst) {
      res.status(404).json({ error: 'Challenge instance could not be found.' });
      return;
    }

    if (!inst.started_at) {
      db.prepare(
        `UPDATE ${ctx.instanceTable} SET started_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
      ).run(Number(inst.id));
      inst.started_at = new Date().toISOString();
    }

    const coreType = normalizeCoreChallengeType(task.taskType);
    const timing = getDefaultDifficultyAndTiming(coreType, task.config);
    const sol = JSON.parse(String(inst.solution_json || '{}')) as Record<string, unknown>;
    const runtime = JSON.parse(String(inst.runtime_state_json || '{}')) as Record<string, unknown>;
    const attemptsUsed = Number(inst.attempts_used || 0);
    const maxAttempts = Number(inst.max_attempts || timing.maxAttempts);
    const timeLimitSec = Number(inst.time_limit_sec || 0);
    const minCompletionSec = Number(inst.min_completion_sec ?? timing.minCompletionSec);
    const elapsedSec = computeElapsedSec(inst.started_at);

    if (
      timeLimitSec > 0 &&
      elapsedSec > timeLimitSec + 10 &&
      ['word_intelligence', 'fashion_intelligence', 'number_intelligence', 'image_reconstruction', 'memory_intelligence', 'colour_precision', 'style_opinion'].includes(coreType)
    ) {
      db.prepare(
        `UPDATE ${ctx.submissionTable} SET status = 'Rejected', ai_verification_notes = 'Challenge timer expired. Reset to attempt a fresh round.', updated_at = datetime('now')
         WHERE session_key = ? AND ${ctx.idColumn} = ? AND task_id = ?`
      ).run(sessionKey, ctx.entityId, taskId);
      const session = ctx.buildSession(sessionKey, req.user?.id ?? null);
      res.json({ submissionStatus: 'Rejected', feedback: 'Time allowance elapsed — tap Reset to start a fresh challenge.', session });
      return;
    }

    if (attemptsUsed >= maxAttempts && ['word_intelligence', 'fashion_intelligence', 'number_intelligence', 'colour_precision', 'style_opinion'].includes(coreType)) {
      res.status(400).json({ error: 'Maximum attempts used for this round. Tap New Challenge to try again.' });
      return;
    }

    let nextStatus: TaskSubmissionStatus = 'In Progress';
    let aiFeedback = '';
    let aiConfidence: number | null = null;
    let aiVerdictJson = '{}';
    let roundAdvanced = false;
    let submittedAnswer = String(
      body.selectedOptionIndex !== undefined ? body.selectedOptionIndex : body.selectedOptionId || body.answer || ''
    ).trim();
    const proofImageUrl = String(body.proofImageUrl || '').trim();

    if (coreType === 'word_intelligence') {
      const rounds = Array.isArray(sol.rounds)
        ? (sol.rounds as Array<{ roundNumber: number; answer: string }>)
        : [];
      const currRound = Math.max(1, Math.min(rounds.length || 1, Number(runtime.currentRound || 1)));
      const active = rounds[currRound - 1];
      const expected = String(active?.answer || sol.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
      const actual = submittedAnswer.toUpperCase().replace(/[^A-Z]/g, '');
      if (!actual) {
        res.status(400).json({ error: 'Assemble or enter your decoded word first.' });
        return;
      }
      if (expected && actual === expected) {
        const solvedWords = Array.isArray(runtime.solvedWords) ? (runtime.solvedWords as string[]) : [];
        if (!solvedWords.includes(expected)) solvedWords.push(expected);
        runtime.solvedWords = solvedWords;
        if (currRound < rounds.length) {
          runtime.currentRound = currRound + 1;
          db.prepare(
            `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(JSON.stringify(runtime), Number(inst.id));
          nextStatus = 'In Progress';
          roundAdvanced = true;
          submittedAnswer = `${solvedWords.length}/${rounds.length} words decoded`;
          aiFeedback = `Verified "${expected}"! Next up: Word ${currRound + 1} of ${rounds.length}.`;
        } else if (elapsedSec < minCompletionSec) {
          nextStatus = 'In Progress';
          aiFeedback = `Completed in ${elapsedSec}s (minimum ${minCompletionSec}s needed for fair verification). Please review carefully before submitting.`;
        } else {
          nextStatus = 'Approved';
          submittedAnswer = `${solvedWords.length}/${rounds.length} words verified (${elapsedSec}s)`;
          aiFeedback = `All ${rounds.length} words verified cleanly!`;
        }
      } else {
        db.prepare(`UPDATE ${ctx.instanceTable} SET attempts_used = attempts_used + 1, updated_at = datetime('now') WHERE id = ?`).run(Number(inst.id));
        const rem = Math.max(0, maxAttempts - (attemptsUsed + 1));
        nextStatus = rem > 0 ? 'In Progress' : 'Rejected';
        aiFeedback =
          rem > 0
            ? `Incorrect arrangement (${rem} attempt${rem === 1 ? '' : 's'} remaining).`
            : 'Attempt limit reached. Tap New Challenge to draw fresh words.';
      }
    } else if (coreType === 'fashion_intelligence') {
      const rounds = Array.isArray(sol.rounds)
        ? (sol.rounds as Array<{ roundNumber: number; correctOptionIndex: number }>)
        : [];
      const currRound = Math.max(1, Math.min(rounds.length || 1, Number(runtime.currentRound || 1)));
      const active = rounds[currRound - 1];
      const chosenIdx = Number(body.selectedOptionIndex);
      const correctIdx = Number(active?.correctOptionIndex ?? sol.correctOptionIndex ?? 0);
      if (!Number.isFinite(chosenIdx) || chosenIdx < 0) {
        res.status(400).json({ error: 'Select one option to submit.' });
        return;
      }
      if (chosenIdx === correctIdx) {
        const solvedRounds = Array.isArray(runtime.solvedRounds) ? (runtime.solvedRounds as number[]) : [];
        if (!solvedRounds.includes(currRound)) solvedRounds.push(currRound);
        runtime.solvedRounds = solvedRounds;
        if (currRound < rounds.length) {
          runtime.currentRound = currRound + 1;
          db.prepare(
            `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(JSON.stringify(runtime), Number(inst.id));
          nextStatus = 'In Progress';
          roundAdvanced = true;
          submittedAnswer = `${currRound}/${rounds.length} questions answered`;
          aiFeedback = `Correct! Question ${currRound + 1} of ${rounds.length} ready.`;
        } else if (elapsedSec < minCompletionSec) {
          nextStatus = 'In Progress';
          aiFeedback = `Completed in ${elapsedSec}s — please ensure genuine reading before submitting (${minCompletionSec}s verification threshold).`;
        } else {
          nextStatus = 'Approved';
          submittedAnswer = `${rounds.length}/${rounds.length} quiz questions verified (${elapsedSec}s)`;
          aiFeedback = `All ${rounds.length} General Knowledge questions verified!`;
        }
      } else {
        db.prepare(`UPDATE ${ctx.instanceTable} SET attempts_used = attempts_used + 1, updated_at = datetime('now') WHERE id = ?`).run(Number(inst.id));
        const rem = Math.max(0, maxAttempts - (attemptsUsed + 1));
        nextStatus = rem > 0 ? 'In Progress' : 'Rejected';
        aiFeedback =
          rem > 0
            ? `Not quite right (${rem} attempt${rem === 1 ? '' : 's'} left). Try another option!`
            : 'Attempt limit reached. Tap New Challenge for a fresh quiz set.';
      }
    } else if (coreType === 'number_intelligence') {
      const rounds = Array.isArray(sol.rounds)
        ? (sol.rounds as Array<{ roundNumber: number; answer: number }>)
        : [];
      const currRound = Math.max(1, Math.min(rounds.length || 1, Number(runtime.currentRound || 1)));
      const active = rounds[currRound - 1];
      const expected = Number(active?.answer ?? sol.answer);
      const actual = Number(submittedAnswer.replace(/,/g, ''));
      if (!submittedAnswer || !Number.isFinite(actual)) {
        res.status(400).json({ error: 'Enter a valid numeric solution.' });
        return;
      }
      if (Number.isFinite(expected) && Math.abs(actual - expected) < 0.0001) {
        const solvedAnswers = Array.isArray(runtime.solvedAnswers) ? (runtime.solvedAnswers as number[]) : [];
        solvedAnswers.push(expected);
        runtime.solvedAnswers = solvedAnswers;
        if (currRound < rounds.length) {
          runtime.currentRound = currRound + 1;
          db.prepare(
            `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(JSON.stringify(runtime), Number(inst.id));
          nextStatus = 'In Progress';
          roundAdvanced = true;
          submittedAnswer = `${currRound}/${rounds.length} sequences solved`;
          aiFeedback = `Correct (${expected})! Puzzle ${currRound + 1} of ${rounds.length} loaded.`;
        } else if (elapsedSec < minCompletionSec) {
          nextStatus = 'In Progress';
          aiFeedback = `Completed in ${elapsedSec}s — minimum ${minCompletionSec}s verification time required.`;
        } else {
          nextStatus = 'Approved';
          submittedAnswer = `${rounds.length}/${rounds.length} puzzles solved (${elapsedSec}s)`;
          aiFeedback = `All ${rounds.length} logical reasoning puzzles verified!`;
        }
      } else {
        db.prepare(`UPDATE ${ctx.instanceTable} SET attempts_used = attempts_used + 1, updated_at = datetime('now') WHERE id = ?`).run(Number(inst.id));
        const rem = Math.max(0, maxAttempts - (attemptsUsed + 1));
        nextStatus = rem > 0 ? 'In Progress' : 'Rejected';
        aiFeedback =
          rem > 0
            ? `Incorrect value (${rem} attempt${rem === 1 ? '' : 's'} remaining).`
            : 'Attempt limit reached. Reset to receive fresh logic puzzles.';
      }
    } else if (coreType === 'image_reconstruction') {
      const moves = Array.isArray(body.moves) ? body.moves.map(Number) : [];
      const initialBoard = Array.isArray(sol.initialBoard) ? sol.initialBoard.map(Number) : [];
      const gridSize = Number(sol.gridSize || 4);
      const maxMoves = Number(sol.maxMoves || 140);
      if (moves.length === 0 || moves.length > maxMoves) {
        res.status(400).json({ error: `Submit a valid move sequence (1–${maxMoves} moves).` });
        return;
      }
      const check = replaySlidingPuzzleMoves(initialBoard, moves, gridSize);
      if (check.valid && check.finalBoard) {
        runtime.currentBoard = check.finalBoard;
        runtime.movesHistory = moves;
        db.prepare(
          `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(runtime), Number(inst.id));
      }
      if (!check.valid || !check.solved) {
        nextStatus = 'In Progress';
        aiFeedback = check.reason || 'Picture puzzle tiles are not yet aligned in solved order.';
      } else if (elapsedSec < minCompletionSec) {
        nextStatus = 'In Progress';
        aiFeedback = `Completed in ${elapsedSec}s (minimum ${minCompletionSec}s verification threshold).`;
      } else {
        submittedAnswer = `4x4 picture solved in ${moves.length} moves (${elapsedSec}s)`;
        nextStatus = 'Approved';
        aiFeedback = `4×4 picture reconstructed cleanly in ${moves.length} verified moves!`;
      }
    } else if (coreType === 'memory_intelligence') {
      const totalPairs = Math.max(1, Number(sol.totalPairs || 10));
      const matchedPairs = Array.isArray(runtime.matchedPairIds) ? (runtime.matchedPairIds as string[]).length : 0;
      const movesUsed = Number(runtime.movesUsed || 0);
      const maxMoves = Number(sol.maxMoves || 30);
      if (matchedPairs < totalPairs || movesUsed > maxMoves) {
        nextStatus = 'In Progress';
        aiFeedback = `Complete all ${totalPairs} pairs (${matchedPairs}/${totalPairs} matched) within ${maxMoves} moves.`;
      } else if (elapsedSec < minCompletionSec) {
        nextStatus = 'In Progress';
        aiFeedback = `Completed in ${elapsedSec}s — please play carefully (minimum ${minCompletionSec}s verification threshold).`;
      } else {
        nextStatus = 'Approved';
        submittedAnswer = `${totalPairs}/${totalPairs} pairs in ${movesUsed} moves (${elapsedSec}s)`;
        aiFeedback = '4×5 memory matrix verified!';
      }
    } else if (coreType === 'colour_precision') {
      const rounds = Array.isArray(sol.rounds) ? sol.rounds : [];
      const currRound = Number(runtime.currentRound || 1);
      const finishedAll = Boolean(inst.completed_at) || currRound > rounds.length;
      if (!finishedAll) {
        nextStatus = 'In Progress';
        aiFeedback = `Finish all ${rounds.length} colour calibration rounds to unlock.`;
      } else if (elapsedSec < minCompletionSec) {
        nextStatus = 'In Progress';
        aiFeedback = `Completed in ${elapsedSec}s — minimum ${minCompletionSec}s verification threshold required.`;
      } else {
        nextStatus = 'Approved';
        submittedAnswer = `${rounds.length}/${rounds.length} colour rounds verified (${elapsedSec}s)`;
        aiFeedback = 'All colour precision rounds verified!';
      }
    } else if (coreType === 'style_opinion') {
      const rounds = Array.isArray(sol.rounds)
        ? (sol.rounds as Array<{
            roundNumber: number;
            roundId: string;
            correctOptionId: string;
            options: Array<{ id: string; title: string }>;
          }>)
        : [];
      const currRound = Math.max(1, Math.min(rounds.length || 1, Number(runtime.currentRound || 1)));
      const active = rounds[currRound - 1];
      const chosenId = String(body.selectedOptionId || '').trim();
      const opt = active?.options?.find((o) => o.id === chosenId);
      if (!active || !opt) {
        res.status(400).json({ error: 'Select the matching knowledge card first.' });
        return;
      }
      if (chosenId === active.correctOptionId) {
        const matchedRoundIds = Array.isArray(runtime.matchedRoundIds) ? (runtime.matchedRoundIds as string[]) : [];
        if (!matchedRoundIds.includes(active.roundId)) matchedRoundIds.push(active.roundId);
        runtime.matchedRoundIds = matchedRoundIds;
        if (currRound < rounds.length) {
          runtime.currentRound = currRound + 1;
          db.prepare(
            `UPDATE ${ctx.instanceTable} SET runtime_state_json = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(JSON.stringify(runtime), Number(inst.id));
          nextStatus = 'In Progress';
          roundAdvanced = true;
          submittedAnswer = `${currRound}/${rounds.length} knowledge cards matched`;
          aiFeedback = `Matched "${opt.title}"! Round ${currRound + 1} of ${rounds.length} ready.`;
        } else if (elapsedSec < minCompletionSec) {
          nextStatus = 'In Progress';
          aiFeedback = `Completed in ${elapsedSec}s — please read each clue carefully (${minCompletionSec}s verification threshold).`;
        } else {
          nextStatus = 'Approved';
          submittedAnswer = `${rounds.length}/${rounds.length} knowledge matches verified (${elapsedSec}s)`;
          aiFeedback = `All ${rounds.length} World Knowledge cards matched!`;
        }
      } else {
        db.prepare(`UPDATE ${ctx.instanceTable} SET attempts_used = attempts_used + 1, updated_at = datetime('now') WHERE id = ?`).run(Number(inst.id));
        const rem = Math.max(0, maxAttempts - (attemptsUsed + 1));
        nextStatus = rem > 0 ? 'In Progress' : 'Rejected';
        aiFeedback =
          rem > 0
            ? `"${opt.title}" does not match the clue (${rem} attempt${rem === 1 ? '' : 's'} remaining).`
            : 'Attempt limit reached. Tap Reset Challenge to try a new round.';
      }
    } else if (coreType === 'referral_challenge') {
      const reqCnt = Math.max(1, Number(task.config.requiredQualifiedReferrals || 1));
      const progress = getReferralProgressForSession({
        sessionKey,
        productId: ctx.referralScopeId,
        taskId,
        requiredCount: reqCnt,
      });
      submittedAnswer = `${progress.referralCode} (${progress.qualifiedCount}/${reqCnt} qualified)`;
      if (progress.met) {
        nextStatus = 'Approved';
        aiFeedback = 'Verified friend referral completed.';
      } else {
        nextStatus = 'In Progress';
        aiFeedback = `Invited clicks alone do not unlock this challenge. ${progress.qualifiedCount}/${reqCnt} qualified friend engagement(s) verified so far.`;
      }
    } else if (coreType === 'social_share' || task.verificationMode === 'ai_vision') {
      if (!proofImageUrl || !proofImageUrl.startsWith('/uploads/')) {
        res.status(400).json({ error: 'Sharing link alone does not complete this task. Upload your screenshot proof below.' });
        return;
      }
      try {
        const verdict = await verifyTaskProofWithAi({
          taskTitle: task.title,
          taskType: task.taskType,
          instructions: task.instructions || task.description,
          accountHandle: task.config.accountHandle,
          proofImageUrl,
          submittedNote: submittedAnswer,
        });
        aiConfidence = verdict.confidence;
        aiFeedback = verdict.feedback;
        aiVerdictJson = JSON.stringify(verdict);
        if (verdict.needsAdminReview) {
          nextStatus = 'Admin Review';
        } else if (verdict.matched) {
          nextStatus = 'Approved';
        } else {
          nextStatus = 'Rejected';
        }
      } catch (err) {
        if (err instanceof GeminiConfigError) {
          nextStatus = 'Admin Review';
          aiFeedback = 'Proof uploaded — queued for ZENZE Admin Review.';
        } else {
          nextStatus = 'Admin Review';
          aiFeedback = 'Proof queued for Admin Review.';
        }
      }
    } else {
      if (!submittedAnswer && (!proofImageUrl || !proofImageUrl.startsWith('/uploads/'))) {
        res.status(400).json({ error: 'Provide proof details or upload a screenshot for Admin Review.' });
        return;
      }
      nextStatus = 'Admin Review';
      aiFeedback = 'Submitted to ZENZE Admin for verification.';
    }

    if (nextStatus === 'Approved') {
      db.prepare(
        `UPDATE ${ctx.instanceTable}
         SET completed_at = COALESCE(completed_at, datetime('now')),
             completion_duration_sec = COALESCE(completion_duration_sec, ?),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(elapsedSec, Number(inst.id));
    }

    db.prepare(
      `INSERT INTO ${ctx.submissionTable} (
        session_key, ${ctx.idColumn}, task_id, user_id, status, submitted_answer,
        proof_image_url, ai_verdict_json, ai_confidence, ai_verification_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_key, ${ctx.idColumn}, task_id) DO UPDATE SET
        user_id = COALESCE(${ctx.submissionTable}.user_id, excluded.user_id),
        status = excluded.status,
        submitted_answer = excluded.submitted_answer,
        proof_image_url = CASE WHEN excluded.proof_image_url != '' THEN excluded.proof_image_url ELSE ${ctx.submissionTable}.proof_image_url END,
        ai_verdict_json = excluded.ai_verdict_json,
        ai_confidence = excluded.ai_confidence,
        ai_verification_notes = excluded.ai_verification_notes,
        updated_at = datetime('now')`
    ).run(
      sessionKey,
      ctx.entityId,
      taskId,
      req.user?.id ?? null,
      nextStatus,
      submittedAnswer,
      proofImageUrl,
      aiVerdictJson,
      aiConfidence,
      aiFeedback
    );

    const session = ctx.buildSession(sessionKey, req.user?.id ?? null);

    res.json({
      submissionStatus: nextStatus,
      roundAdvanced,
      feedback: aiFeedback,
      session,
    });
  };

  app.post(
    '/api/products/:slug/tasks/:taskId/submit',
    optionalAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const prod = db
        .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
        .get(String(req.params.slug || '')) as Record<string, unknown> | undefined;
      if (!prod) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      await handleChallengeSubmit(
        {
          targetType: 'product',
          entityId: Number(prod.id),
          entityRow: prod,
          referralScopeId: Number(prod.id),
          instanceTable: 'session_challenge_instances',
          submissionTable: 'customer_task_submissions',
          idColumn: 'product_id',
          buildSession: (sKey, uid) => buildCustomerTaskSessionResponse({ productRow: prod, sessionKey: sKey, userId: uid }),
        },
        req,
        res
      );
    }
  );

  // ==================== STITCH MY DRESS (TAILOR DESIGN) TASKS & GAMES ENDPOINTS ====================

  app.get('/api/tailor-designs/:id/tasks', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const designId = Number(req.params.id);
    const designRow = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
      .get(designId) as Record<string, unknown> | undefined;
    if (!designRow) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const headerKey = req.headers['x-zenze-task-session'];
    const sessionKey =
      (typeof req.query.sessionKey === 'string' && req.query.sessionKey.trim()) ||
      (typeof headerKey === 'string' && headerKey.trim()) ||
      `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

    if (req.user?.id) {
      bindGuestTaskSessionToUser(sessionKey, req.user.id);
    }

    const session = buildTailorDesignTaskSessionResponse({
      designRow,
      sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ session });
  });

  app.post('/api/tailor-designs/:id/tasks/:taskId/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const designId = Number(req.params.id);
    const designRow = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
      .get(designId) as Record<string, unknown> | undefined;
    if (!designRow) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    handleChallengeStart(
      {
        targetType: 'tailor_design',
        entityId: designId,
        entityRow: designRow,
        referralScopeId: -designId,
        instanceTable: 'tailor_design_challenge_instances',
        submissionTable: 'tailor_design_task_submissions',
        idColumn: 'tailor_design_id',
        buildSession: (sKey, uid) =>
          buildTailorDesignTaskSessionResponse({ designRow, sessionKey: sKey, userId: uid }),
      },
      req,
      res
    );
  });

  app.post('/api/tailor-designs/:id/tasks/:taskId/action', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const designId = Number(req.params.id);
    const designRow = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
      .get(designId) as Record<string, unknown> | undefined;
    if (!designRow) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    handleChallengeAction(
      {
        targetType: 'tailor_design',
        entityId: designId,
        entityRow: designRow,
        referralScopeId: -designId,
        instanceTable: 'tailor_design_challenge_instances',
        submissionTable: 'tailor_design_task_submissions',
        idColumn: 'tailor_design_id',
        buildSession: (sKey, uid) =>
          buildTailorDesignTaskSessionResponse({ designRow, sessionKey: sKey, userId: uid }),
      },
      req,
      res
    );
  });

  app.post(
    '/api/tailor-designs/:id/tasks/:taskId/submit',
    optionalAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const designId = Number(req.params.id);
      const designRow = db
        .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
        .get(designId) as Record<string, unknown> | undefined;
      if (!designRow) {
        res.status(404).json({ error: 'Tailor design not found.' });
        return;
      }
      await handleChallengeSubmit(
        {
          targetType: 'tailor_design',
          entityId: designId,
          entityRow: designRow,
          referralScopeId: -designId,
          instanceTable: 'tailor_design_challenge_instances',
          submissionTable: 'tailor_design_task_submissions',
          idColumn: 'tailor_design_id',
          buildSession: (sKey, uid) =>
            buildTailorDesignTaskSessionResponse({ designRow, sessionKey: sKey, userId: uid }),
        },
        req,
        res
      );
    }
  );

  // ==================== PUBLIC REFERRAL TRACKING ENDPOINTS ====================

  app.post('/api/referrals/track-visit', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      referralCode?: string;
      visitorKey?: string;
      qualifyEngagement?: boolean;
    };
    const code = String(body.referralCode || '').trim().toUpperCase();
    const visitorKey = String(body.visitorKey || req.headers['x-zenze-task-session'] || '').trim();
    const ipHash = hashSignal(req.ip || req.socket.remoteAddress || 'unknown');
    const uaHash = hashSignal(String(req.headers['user-agent'] || 'ua'));

    // Anti-self-referral: raw clicks or unauthenticated same-IP+UA never qualify;
    // only distinct authenticated users or explicitly verified distinct-device engagements qualify.
    const result = qualifyReferralVisitOrSignup({
      referralCode: code,
      visitorKey,
      visitorUserId: req.user?.id ?? null,
      visitorEmail: req.user?.email || '',
      ipHash,
      uaHash,
      isSignup: Boolean(req.user?.id && body.qualifyEngagement),
    });

    res.json(result);
  });

  // ==================== RETURN POLICY CONFIG & SIMPLIFIED ADMIN ORDERS ====================

  app.get('/api/admin/return-policy', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ policy: getReturnPolicyConfig() });
  });

  app.put('/api/admin/return-policy', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const updated = saveReturnPolicyConfig((req.body || {}) as Record<string, unknown>);
    logBusinessAudit({
      entityType: 'return_policy',
      entityId: 'zenze_return_policy_config',
      action: 'update',
      summary: `Updated return policy config (Normal deduction: ₹${updated.normalOrderDeductionEnabled ? updated.normalOrderDeductionAmount : 0})`,
      after: updated,
      actorEmail: req.user!.email,
    });
    res.json({ policy: updated });
  });

  app.get('/api/admin/simple-orders', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const orders = db.prepare(`SELECT * FROM orders ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const hydrated = orders.map((o) => {
      const orderId = Number(o.id);
      const items = db
        .prepare(`SELECT * FROM order_items WHERE order_id = ?`)
        .all(orderId) as Array<Record<string, unknown>>;
      const returnReq = db
        .prepare(`SELECT * FROM return_requests WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
        .get(orderId) as Record<string, unknown> | undefined;

      let refundCalc = null;
      if (returnReq && items[0]) {
        refundCalc = calculateReturnRefundBreakdown({
          orderId,
          orderItemId: Number(items[0].id),
          reasonCode: String(returnReq.reason_code || ''),
        });
      }

      const refundRec = returnReq
        ? (db
            .prepare(`SELECT * FROM refund_records WHERE return_request_id = ?`)
            .get(Number(returnReq.id)) as Record<string, unknown> | undefined)
        : undefined;

      const payRow = db
        .prepare(`SELECT method FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
        .get(orderId) as { method: string } | undefined;

      const parsedDeliveryAddress = (() => {
        try {
          return JSON.parse(String(o.delivery_address_json || '{}')) as Record<string, unknown>;
        } catch {
          return {} as Record<string, unknown>;
        }
      })();

      return {
        ...o,
        paymentMethod: String(o.payment_method || payRow?.method || 'COD').toUpperCase(),
        orderPricingType: String(o.order_pricing_type || 'normal'),
        customerIpAddress: normalizePublicIp(o.customer_ip_address) || '',
        pickupLocationCoordinates: String(
          o.pickup_location_coordinates || parsedDeliveryAddress.pickupLocationCoordinates || ''
        ),
        deliveryAddress: parsedDeliveryAddress,
        items,
        statusHistory: listOrderStatusHistory(orderId),
        returnSummary: returnReq
          ? {
              returnId: Number(returnReq.id),
              returnNumber: String(returnReq.return_number),
              requestType: String(returnReq.request_type),
              reasonCode: String(returnReq.reason_code),
              reasonLabel: String(returnReq.reason_label),
              status: String(returnReq.status),
              refundStatus: refundRec ? String(refundRec.status) : 'pending',
              refundCalculation: refundCalc,
            }
          : null,
      };
    });
    res.json({ orders: hydrated, returnPolicy: getReturnPolicyConfig() });
  });

  app.put('/api/admin/orders/:id/simple-update', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const body = (req.body || {}) as {
      orderStatus?: string;
      statusNote?: string;
      paymentStatus?: 'pending' | 'advance_paid' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
    };

    const nextOrderStatus = body.orderStatus ? String(body.orderStatus).trim() : String(existing.order_status);
    const isCodOrder = String(existing.payment_method || 'COD').toUpperCase() === 'COD';
    const validPaymentStatuses = isCodOrder
      ? ['pending', 'paid', 'partially_refunded', 'refunded', 'failed']
      : ['pending', 'advance_paid', 'paid', 'partially_refunded', 'refunded', 'failed'];
    if (body.paymentStatus !== undefined && !validPaymentStatuses.includes(body.paymentStatus)) {
      res.status(400).json({
        error: isCodOrder
          ? `Invalid COD payment status "${body.paymentStatus}". Allowed: ${validPaymentStatuses.join(', ')}.`
          : `Invalid payment status "${body.paymentStatus}".`,
      });
      return;
    }
    const nextPaymentStatus =
      body.paymentStatus !== undefined ? body.paymentStatus : String(existing.payment_status);

    if (body.orderStatus !== undefined) {
      const result = setManualOrderStatus({
        orderId,
        nextOrderStatus,
        nextPaymentStatus,
        note: body.statusNote,
        updatedBy: req.user!.email,
      });
      if (result.error) {
        res.status(result.statusCode || 400).json({ error: result.error });
        return;
      }
    } else {
      const syncPaid = nextPaymentStatus === 'paid' ? 1 : 0;
      const syncPending = nextPaymentStatus === 'pending' ? 1 : 0;
      db.prepare(
        `UPDATE orders
         SET payment_status = ?,
             amount_paid = CASE WHEN ? = 1 THEN total_amount WHEN ? = 1 THEN 0 ELSE amount_paid END,
             remaining_balance = CASE WHEN ? = 1 THEN 0 WHEN ? = 1 THEN total_amount ELSE remaining_balance END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextPaymentStatus, syncPaid, syncPending, syncPaid, syncPending, orderId);
      if (syncPaid) {
        db.prepare(
          `UPDATE payments SET status = 'verified', verified_at = COALESCE(verified_at, datetime('now')) WHERE order_id = ?`
        ).run(orderId);
      } else if (syncPending) {
        db.prepare(`UPDATE payments SET status = 'created', verified_at = NULL WHERE order_id = ?`).run(orderId);
      }
      evaluateOrderReferralReward(orderId);
    }

    const parcelRow = db.prepare(`SELECT id FROM parcels WHERE order_id = ?`).get(orderId) as { id: number } | undefined;
    if (parcelRow) {
      const mappedParcel =
        nextOrderStatus === 'Order Confirmed'
          ? 'Order Confirmed'
          : nextOrderStatus === 'Preparing'
            ? 'Preparing'
            : nextOrderStatus === 'Packing' || nextOrderStatus === 'Ready for Dispatch'
              ? 'Packed'
              : nextOrderStatus === 'Shipped'
                ? 'Dispatched'
                : nextOrderStatus === 'Delivered'
                  ? 'Delivered'
                  : null;
      if (mappedParcel) {
        updateParcelStatus({
          parcelId: Number(parcelRow.id),
          status: mappedParcel,
          note: String(body.statusNote || '').trim() || `Updated manually by Admin (${req.user!.email})`,
          actorEmail: req.user!.email,
        });
      }
    }

    logBusinessAudit({
      entityType: 'order',
      entityId: String(existing.order_number),
      action: 'admin_manual_order_update',
      summary: `Manual Admin update: status=${nextOrderStatus}, payment=${nextPaymentStatus}`,
      before: { orderStatus: existing.order_status, paymentStatus: existing.payment_status },
      after: { orderStatus: nextOrderStatus, paymentStatus: nextPaymentStatus },
      actorEmail: req.user!.email,
    });

    res.json({
      updated: true,
      orderStatus: nextOrderStatus,
      paymentStatus: nextPaymentStatus,
      statusHistory: listOrderStatusHistory(orderId),
    });
  });
}
