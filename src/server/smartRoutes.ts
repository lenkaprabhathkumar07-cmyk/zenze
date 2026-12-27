import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { db, UPLOAD_ROOT } from './db.ts';
import { optionalAuth, requireAdmin, type AuthenticatedRequest } from './auth.ts';
import { hydrateProduct, slugify } from './catalog.ts';
import { normalizePublicIp, validateOptionalUserIpAddress } from './ipUtils.ts';
import {
  checkSupabaseConnection,
  mirrorAdminSettingsToSupabase,
} from './supabaseClient.ts';
import {
  fetchOrdersFromSupabase,
  getSupabaseOrdersHealth,
  mirrorOrderStatusToSupabase,
  syncAllLocalOrdersToSupabase,
} from './supabaseOrders.ts';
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
  isManualOrderStatus,
  listOrderStatusHistory,
  setManualOrderStatus,
} from './featureService.ts';
import {
  buildDeliveryGuaranteeOrderSummary,
  evaluateAndApplyDelayedDeliveryBenefits,
} from './deliveryGuaranteeService.ts';
import {
  buildStudioViewsFromPhotos,
  computeDraftCompleteness,
  createEmptyAiProductDraft,
  evaluateSmartPricing,
  GeminiConfigError,
  getGeminiModelOverview,
  runAdminAssistantTurn,
  streamAdminAssistantTurn,
} from './ai.ts';
import {
  addPlayerMysteryJournalNote,
  bindGuestMysterySessionToUser,
  buildCustomerMysterySessionResponse,
  buildTailorDesignMysterySessionResponse,
  completeUniqueMysteryStage,
  computeMysteryAnalytics,
  deletePlayerMysteryJournalNote,
  getAdminMysteryGameLevels,
  listAdminMysteryAssignments,
  listAdminMysteryGames,
  performMysterySlotAction,
  resetMysterySlot,
  reshuffleAdminMysteryAssignment,
  revealMysterySlotHint,
  startMysterySlot,
  submitMysterySlotAnswer,
  updateAdminMysteryGame,
  updateAdminMysteryLevelOverride,
  getUniqueGameSettingsBundle,
  updateUniqueGameGlobalSettings,
  updateUniqueGameLevelSettings,
  resetUniqueGameLevelSettings,
} from './mysteryService.ts';
import {
  createGameLibraryEntry,
  deleteGameLibraryEntry,
  getGameAdminDetail,
  getGameLibraryUsage,
  listGameLibrary,
  saveGameProductAssignments,
  updateGameLibraryEntry,
  validateAssignedGameId,
} from './gameLibraryService.ts';
import {
  addAdminPlaytestJournalNote,
  createAdminPlaytestSession,
  deleteAdminPlaytestJournalNote,
  getMysteryMissionAdminOverview,
  performAdminPlaytestAction,
  revealAdminPlaytestHint,
  saveMysteryMissionProductAssignments,
  startAdminPlaytestSlot,
  submitAdminPlaytestAnswer,
  updateMysteryMissionGame,
  updateMysteryMissionLevel,
} from './mysteryMissionService.ts';
import {
  abandonCartUnlockRun,
  assertCartUnlockMysteryRunActive,
  completeCartUnlockRun,
  confirmCartUnlockLaunch,
  failCartUnlockLaunch,
  getAdminCartUnlockOverview,
  getCartUnlockRunByToken,
  getCartUnlockSettings,
  getCartUnlockStatus,
  grantCartGameChance,
  reviveCartUnlockRun,
  finalizeTimedOutCartUnlockRun,
  saveCartUnlockSettings,
  startCartUnlockRun,
} from './cartUnlockService.ts';
import {
  completeSurvivalSprintAttempt,
  ensureSurvivalSprintSchema,
  failSurvivalSprintAttempt,
  getAdminSurvivalSprintOverview,
  getSurvivalSprintLevel,
  getSurvivalSprintPublicCatalog,
  getSurvivalSprintSettings,
  reviveSurvivalSprintAttempt,
  saveSurvivalSprintSettings,
  startSurvivalSprintAttempt,
  updateSurvivalSprintLevel,
} from './survivalSprintService.ts';
import { getLevelDifficultyTier, MYSTERY_GAME_MAP, MYSTERY_GAMES_CATALOG } from '../shared/mysteryGames.ts';
import { resolveDepartmentGender } from '../shared/gender.ts';
import type {
  AiAdminSessionState,
  AiChatMessage,
  AiPendingOrderAction,
  AiProductDraft,
  Category,
  MysteryHubSessionSummary,
  ProductType,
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

    const availableTasks: never[] = [];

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

    const gameAnalytics: never[] = [];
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
      proposedGameAction?: unknown;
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

    const finalReply = params.turn.reply;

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

      // Mystery Game assignments are generated dynamically per customer/dress from the 50 ZENZE Mystery Games.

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

  // ==================== ADMIN ZENZE MYSTERY MISSION (SINGLE 5-LEVEL GAME) ====================

  app.get('/api/admin/mystery-mission', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const overview = getMysteryMissionAdminOverview();
    if (!overview) {
      res.status(404).json({ error: 'ZENZE MYSTERY MISSION is not initialized.' });
      return;
    }
    res.json(overview);
  });

  app.put('/api/admin/mystery-mission', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      title?: unknown;
      coverImageUrl?: unknown;
      description?: unknown;
      status?: unknown;
    };
    const result = updateMysteryMissionGame(body);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    logBusinessAudit({
      actorEmail: req.user?.email,
      action: 'update_mystery_mission_game',
      entityType: 'zenze_game_library',
      entityId: result.overview?.game.id ?? 0,
      summary: `Updated ZENZE MYSTERY MISSION (${result.overview?.game.title}, status: ${result.overview?.game.status})`,
    });
    res.json(result.overview);
  });

  app.put('/api/admin/mystery-mission/levels/:levelNumber', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const levelNumber = Number(req.params.levelNumber);
    const body = (req.body || {}) as {
      title?: unknown;
      description?: unknown;
      storyIntro?: unknown;
      storyOutro?: unknown;
      hints?: unknown;
      isActive?: unknown;
    };
    const result = updateMysteryMissionLevel(levelNumber, body);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    logBusinessAudit({
      actorEmail: req.user?.email,
      action: 'update_mystery_mission_level',
      entityType: 'zenze_mystery_mission_levels',
      entityId: levelNumber,
      summary: `Updated Level ${levelNumber} (${result.level?.difficultyLabel}): ${result.level?.title}`,
    });
    res.json({ level: result.level });
  });

  app.put('/api/admin/mystery-mission/assignments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { productIds?: unknown };
    const result = saveMysteryMissionProductAssignments(body.productIds);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    logBusinessAudit({
      actorEmail: req.user?.email,
      action: 'update_mystery_mission_assignments',
      entityType: 'zenze_game_library',
      entityId: result.overview?.game.id ?? 0,
      summary: `Saved ${result.assignedProductIds?.length ?? 0} assigned product(s) for ZENZE MYSTERY MISSION`,
    });
    res.json(result);
  });

  // Generic per-game Admin detail & scoped product assignments (used by GRAND MERIDIAN: SOLO SURVIVOR)
  app.get('/api/admin/game-library/:id/detail', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.id);
    const detail = getGameAdminDetail(gameId);
    if (!detail) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    res.json(detail);
  });

  app.put('/api/admin/game-library/:id/assignments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.id);
    const body = (req.body || {}) as { productIds?: unknown };
    const result = saveGameProductAssignments(gameId, body.productIds);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    logBusinessAudit({
      actorEmail: req.user?.email,
      action: 'update_game_product_assignments',
      entityType: 'zenze_game_library',
      entityId: gameId,
      summary: `Saved ${result.assignedProductIds?.length ?? 0} assigned product(s) for ${result.detail?.game.title || `Game #${gameId}`}`,
    });
    res.json(result);
  });

  // Admin isolated in-memory 3D playtest endpoints (ZERO customer attempts consumed, ZERO rewards created)
  app.post('/api/admin/mystery-mission/playtest/session', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const created = createAdminPlaytestSession(Number(req.user!.id));
    res.json(created);
  });

  app.post('/api/admin/mystery-mission/playtest/:slotIndex/start', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const slotIndex = Number(req.params.slotIndex);
    const sessionKey = String((req.body || {}).sessionKey || '');
    const result = startAdminPlaytestSlot(sessionKey, Number(req.user!.id), slotIndex);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.json({ started: true, session: result.session });
  });

  app.post('/api/admin/mystery-mission/playtest/:slotIndex/action', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const slotIndex = Number(req.params.slotIndex);
    const body = (req.body || {}) as { sessionKey?: string; action?: string; payload?: Record<string, unknown> };
    const result = performAdminPlaytestAction(
      String(body.sessionKey || ''),
      Number(req.user!.id),
      slotIndex,
      String(body.action || ''),
      body.payload && typeof body.payload === 'object' ? body.payload : {}
    );
    if (!result.ok && result.statusCode) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/mystery-mission/playtest/:slotIndex/hint', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const slotIndex = Number(req.params.slotIndex);
    const sessionKey = String((req.body || {}).sessionKey || '');
    const result = revealAdminPlaytestHint(sessionKey, Number(req.user!.id), slotIndex);
    if (!result.ok && result.statusCode) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/mystery-mission/playtest/:slotIndex/submit', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const slotIndex = Number(req.params.slotIndex);
    const body = (req.body || {}) as Record<string, unknown>;
    const result = submitAdminPlaytestAnswer(
      String(body.sessionKey || ''),
      Number(req.user!.id),
      slotIndex,
      body
    );
    if (!result.ok && result.statusCode) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/mystery-mission/playtest/:slotIndex/journal', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const slotIndex = Number(req.params.slotIndex);
    const body = (req.body || {}) as { sessionKey?: string; title?: string; content?: string };
    const result = addAdminPlaytestJournalNote(
      String(body.sessionKey || ''),
      Number(req.user!.id),
      slotIndex,
      String(body.title || ''),
      String(body.content || '')
    );
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/admin/mystery-mission/playtest/:slotIndex/journal/:noteId', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const noteId = Number(req.params.noteId);
    const sessionKey = String(req.query.sessionKey || (req.body || {}).sessionKey || '');
    const result = deleteAdminPlaytestJournalNote(sessionKey, Number(req.user!.id), noteId);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // ==================== ADMIN ZENZE MYSTERY GAMES MANAGEMENT (LEGACY READ/AUDIT) ====================

  app.get('/api/admin/mystery-games', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ games: listAdminMysteryGames() });
  });

  app.get('/api/admin/mystery-games/:gameId/levels', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.gameId);
    const meta = MYSTERY_GAME_MAP.get(gameId);
    if (!meta) {
      res.status(404).json({ error: 'Mystery Game not found.' });
      return;
    }
    const game = listAdminMysteryGames().find((g) => g.id === gameId) || null;
    const levels = getAdminMysteryGameLevels(gameId);
    res.json({ game, levels });
  });

  app.put('/api/admin/mystery-games/:gameId', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.gameId);
    const body = (req.body || {}) as {
      title?: string;
      tagline?: string;
      rulesSummary?: string;
      isActive?: boolean;
    };
    const updated = updateAdminMysteryGame(gameId, body);
    if (!updated) {
      res.status(404).json({ error: 'Mystery Game not found.' });
      return;
    }
    res.json({ game: updated });
  });

  app.put('/api/admin/mystery-games/:gameId/levels/:levelNumber', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.gameId);
    const levelNumber = Number(req.params.levelNumber);
    if (!MYSTERY_GAME_MAP.has(gameId) || !Number.isFinite(levelNumber) || levelNumber < 1 || levelNumber > 50) {
      res.status(400).json({ error: 'Invalid gameId or levelNumber (must be 1–50).' });
      return;
    }
    const body = (req.body || {}) as { isActive?: boolean; hints?: string[] };
    const updated = updateAdminMysteryLevelOverride({
      gameId,
      levelNumber,
      isActive: body.isActive,
      hints: body.hints,
    });
    if (!updated) {
      res.status(404).json({ error: 'Level could not be updated.' });
      return;
    }
    res.json({ level: updated });
  });

  app.get('/api/admin/mystery-assignments', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ assignments: listAdminMysteryAssignments() });
  });

  app.post('/api/admin/mystery-assignments/:id/reshuffle', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const assignmentId = Number(req.params.id);
    const result = reshuffleAdminMysteryAssignment(assignmentId);
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Could not reshuffle assignment.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/mystery-analytics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(computeMysteryAnalytics());
  });

  // ==================== UNIQUE GAMES HINT, TUTORIAL & DIFFICULTY SETTINGS ====================

  app.get('/api/unique-games/settings', (_req: Request, res: Response) => {
    res.json({ settings: getUniqueGameSettingsBundle() });
  });

  app.get('/api/admin/unique-games/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ settings: getUniqueGameSettingsBundle() });
  });

  app.put('/api/admin/unique-games/settings/global', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      hintsEnabled?: boolean;
      tutorialEnabled?: boolean;
      hintsPerLevel?: 1 | 2 | 3;
      hintAffectsReward?: boolean;
    };
    const settings = updateUniqueGameGlobalSettings(body);
    res.json({ settings });
  });

  app.put('/api/admin/unique-games/settings/:gameId/:level', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.gameId);
    const level = Number(req.params.level);
    if (!Number.isInteger(gameId) || gameId < 1 || gameId > 50 || !Number.isInteger(level) || level < 1 || level > 5) {
      res.status(400).json({ error: 'Invalid gameId (1–50) or level (1–5).' });
      return;
    }
    const body = (req.body || {}) as {
      hintsEnabled?: boolean;
      difficultyLabel?: string;
      hints?: string[];
    };
    const settings = updateUniqueGameLevelSettings({
      gameId,
      level,
      hintsEnabled: body.hintsEnabled,
      difficultyLabel: body.difficultyLabel,
      hints: body.hints,
    });
    res.json({ settings });
  });

  app.delete('/api/admin/unique-games/settings/:gameId/:level', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.gameId);
    const level = Number(req.params.level);
    if (!Number.isInteger(gameId) || gameId < 1 || gameId > 50 || !Number.isInteger(level) || level < 1 || level > 5) {
      res.status(400).json({ error: 'Invalid gameId (1–50) or level (1–5).' });
      return;
    }
    const settings = resetUniqueGameLevelSettings(gameId, level);
    res.json({ settings });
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
          error: 'When ZENZE UNLOCK is enabled, enter a Special Price greater than ₹0 and lower than the normal selling price.',
        });
        return;
      }
    }

    if (b.tasksEnabled !== undefined || b.taskCompletionPrice !== undefined) {
      db.prepare(
        `UPDATE products SET tasks_enabled = ?, task_completion_price = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(nextTasksEnabled, nextPriceVal, productId);
    }

    const updatedProd = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
    res.json({ product: hydrateProduct(updatedProd, true) });
  });

  // ==================== CUSTOMER MYSTERY GAMES HUB & SPECIAL PRICE UNLOCK ====================

  const handleMysteryHub = (req: AuthenticatedRequest, res: Response) => {
    const headerKey = req.headers['x-zenze-task-session'];
    const sessionKey =
      (typeof req.query.sessionKey === 'string' && req.query.sessionKey.trim()) ||
      (typeof headerKey === 'string' && headerKey.trim()) ||
      `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

    if (req.user?.id) {
      bindGuestMysterySessionToUser(sessionKey, req.user.id);
    }

    const dbGames = db
      .prepare(`SELECT * FROM mystery_games WHERE is_active = 1 ORDER BY id ASC`)
      .all() as Array<Record<string, unknown>>;

    const games = dbGames.map((g) => {
      const fallback = MYSTERY_GAME_MAP.get(Number(g.id)) || MYSTERY_GAMES_CATALOG[0];
      return {
        id: Number(g.id),
        slug: String(g.slug || fallback.slug),
        title: String(g.title || fallback.title),
        category: String(g.category || fallback.category),
        mechanic: String(g.mechanic || fallback.mechanic),
        variantKey: String(g.variant_key || fallback.variantKey),
        tagline: String(g.tagline || fallback.tagline),
        rulesSummary: String(g.rules_summary || fallback.rulesSummary),
        totalLevels: 50,
      };
    });

    const eligibleCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM products
         WHERE is_published = 1 AND tasks_enabled = 1 AND task_completion_price IS NOT NULL AND task_completion_price > 0`
      )
      .get() as { cnt: number };

    const sessionRows = req.user?.id
      ? db
          .prepare(
            `SELECT DISTINCT cma.target_id AS product_id, cma.updated_at
             FROM customer_mystery_assignments cma
             JOIN products p ON p.id = cma.target_id
             WHERE cma.target_type = 'product'
               AND (cma.user_id = ? OR cma.session_key = ?)
               AND p.is_published = 1
               AND p.tasks_enabled = 1
               AND p.task_completion_price IS NOT NULL
               AND p.task_completion_price > 0
             ORDER BY cma.updated_at DESC
             LIMIT 24`
          )
          .all(req.user.id, sessionKey)
      : db
          .prepare(
            `SELECT DISTINCT cma.target_id AS product_id, cma.updated_at
             FROM customer_mystery_assignments cma
             JOIN products p ON p.id = cma.target_id
             WHERE cma.target_type = 'product'
               AND cma.session_key = ?
               AND p.is_published = 1
               AND p.tasks_enabled = 1
               AND p.task_completion_price IS NOT NULL
               AND p.task_completion_price > 0
             ORDER BY cma.updated_at DESC
             LIMIT 24`
          )
          .all(sessionKey);

    const activeSessions: MysteryHubSessionSummary[] = [];
    for (const sRow of sessionRows as Array<{ product_id: number; updated_at?: string }>) {
      const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(sRow.product_id)) as
        | Record<string, unknown>
        | undefined;
      if (!prod) continue;
      const cat = db
        .prepare(`SELECT parent_section FROM categories WHERE id = ?`)
        .get(Number(prod.category_id)) as { parent_section: string } | undefined;
      const sess = buildCustomerMysterySessionResponse({
        productRow: prod,
        sessionKey,
        userId: req.user?.id ?? null,
      });
      if (!sess.hasSpecialOffer) continue;
      activeSessions.push({
        productId: sess.productId,
        productSlug: String(sess.productSlug || prod.slug || ''),
        productName: sess.productName,
        productImageUrl: String(sess.productImageUrl || ''),
        departmentGender: resolveDepartmentGender(cat?.parent_section),
        normalPrice: sess.normalPrice,
        specialPrice: sess.specialPrice,
        totalRequired: sess.totalRequired,
        completedCount: sess.completedCount,
        pendingCount: sess.slots.filter((sl) => sl.status !== 'Completed').length,
        unlockedSpecialPrice: sess.unlockedSpecialPrice,
        sessionKey: sess.sessionKey,
        updatedAt: String(sRow.updated_at || ''),
      });
    }

    res.json({
      sessionKey,
      games,
      activeSessions,
      eligibleProductsCount: Number(eligibleCountRow?.cnt ?? 0),
      totalCompletedAcrossProducts: activeSessions.reduce((sum, s) => sum + s.completedCount, 0),
      unlockedProductsCount: activeSessions.filter((s) => s.unlockedSpecialPrice).length,
      difficultyGuide: [
        { level: 1, tier: getLevelDifficultyTier(1), summary: 'Comparatively Easy 3D tutorial chapter' },
        { level: 2, tier: getLevelDifficultyTier(2), summary: 'Hard — escalates through Very Hard, Extremely Hard, Brutal & Level 50 Master Mystery' },
      ],
    });
  };

  app.get('/api/mystery-games/hub', optionalAuth, handleMysteryHub);
  app.get('/api/challenges/hub', optionalAuth, handleMysteryHub);

  // -------------------- Cart ZENZE UNLOCK 5-Level 7-Min Challenge Endpoints --------------------

  const readCartUnlockSessionKey = (req: AuthenticatedRequest): string => {
    const headerKey = req.headers['x-zenze-task-session'];
    const bodyKey = typeof (req.body as { sessionKey?: string })?.sessionKey === 'string'
      ? (req.body as { sessionKey?: string }).sessionKey!.trim()
      : '';
    const queryKey = typeof req.query.sessionKey === 'string' ? req.query.sessionKey.trim() : '';
    return bodyKey || queryKey || (typeof headerKey === 'string' && headerKey.trim()) || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  };

  app.get('/api/cart-unlock/status', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const productIds = typeof req.query.productIds === 'string' ? req.query.productIds : '';
    let cartSnapshot: unknown = undefined;
    if (typeof req.query.cartSnapshot === 'string' && req.query.cartSnapshot.trim()) {
      try {
        cartSnapshot = JSON.parse(req.query.cartSnapshot);
      } catch {
        cartSnapshot = undefined;
      }
    }
    const status = getCartUnlockStatus({
      userId: req.user?.id ?? null,
      sessionKey,
      productIds,
      cartSnapshot,
    });
    res.json({ sessionKey, ...status });
  });

  app.post('/api/cart-unlock/grant-chance', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as {
      eventId?: unknown;
      productId?: unknown;
      reason?: unknown;
      deltaQty?: unknown;
    };
    const reasonRaw = String(body.reason || '').trim();
    const reason =
      reasonRaw === 'qty_increase'
        ? 'qty_increase'
        : reasonRaw === 'cart_add'
          ? 'cart_add'
          : ('' as 'cart_add');
    const result = grantCartGameChance({
      eventId: String(body.eventId || ''),
      userId: req.user?.id ?? null,
      sessionKey,
      productId: Number(body.productId),
      reason,
      deltaQty: body.deltaQty === undefined ? 1 : Number(body.deltaQty),
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to grant game chance.',
        ...result.balances,
      });
      return;
    }
    res.json({
      ok: true,
      sessionKey,
      granted: result.granted,
      duplicate: result.duplicate,
      ...result.balances,
    });
  });

  app.post('/api/cart-unlock/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as {
      cartId?: unknown;
      gameId?: unknown;
      productIds?: unknown;
      cartSnapshot?: unknown;
    };
    const parsedGameId =
      body.gameId !== undefined && body.gameId !== null && body.gameId !== ''
        ? Number(body.gameId)
        : null;
    const result = startCartUnlockRun({
      userId: req.user?.id ?? null,
      sessionKey,
      cartId: typeof body.cartId === 'string' ? body.cartId.trim().slice(0, 120) : null,
      gameId: parsedGameId && Number.isInteger(parsedGameId) && parsedGameId > 0 ? parsedGameId : null,
      productIds: body.productIds ?? [],
      cartSnapshot: body.cartSnapshot,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to start ZENZE UNLOCK challenge.',
        status: result.status,
      });
      return;
    }
    res.json({
      resumed: Boolean(result.resumed),
      run: result.run,
      session: result.session,
      status: result.status,
    });
  });

  // Admin Games Management (Game Library CRUD)
  app.get('/api/admin/game-library', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const publishedOnly = req.query.published === '1' || req.query.published === 'true';
    res.json({ games: listGameLibrary({ publishedOnly }) });
  });

  app.post('/api/admin/game-library', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = createGameLibraryEntry(body);
    if (!result.ok || !result.game) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to create game.' });
      return;
    }
    logBusinessAudit({
      entityType: 'game_library',
      entityId: String(result.game.id),
      action: 'create',
      summary: `Added game "${result.game.title}" (${result.game.status}, engine: ${result.game.engineKey})`,
      after: result.game,
      actorEmail: req.user!.email,
    });
    res.status(201).json({ game: result.game });
  });

  app.put('/api/admin/game-library/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.id);
    const body = (req.body || {}) as Record<string, unknown>;
    const result = updateGameLibraryEntry(gameId, body);
    if (!result.ok || !result.game) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to update game.' });
      return;
    }
    logBusinessAudit({
      entityType: 'game_library',
      entityId: String(result.game.id),
      action: 'update',
      summary: `Updated game "${result.game.title}" (${result.game.status}, engine: ${result.game.engineKey})`,
      after: result.game,
      actorEmail: req.user!.email,
    });
    res.json({ game: result.game });
  });

  app.get('/api/admin/game-library/:id/usage', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.id);
    const usage = getGameLibraryUsage(gameId);
    if (!usage) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    res.json({ usage });
  });

  app.delete('/api/admin/game-library/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const gameId = Number(req.params.id);
    const confirmed =
      req.query.confirm === 'true' ||
      req.query.confirm === '1' ||
      Boolean((req.body as { confirm?: unknown } | undefined)?.confirm);
    const result = deleteGameLibraryEntry(gameId, confirmed);
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to delete game.',
        usage: result.usage,
      });
      return;
    }
    logBusinessAudit({
      entityType: 'game_library',
      entityId: String(gameId),
      action: 'delete',
      summary: `Deleted game "${result.usage?.title || gameId}"`,
      actorEmail: req.user!.email,
    });
    res.json({ deleted: true, gameId });
  });

  app.put('/api/admin/products/:id/assigned-game', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown> | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const body = (req.body || {}) as { assignedGameId?: unknown };
    const validated = validateAssignedGameId(body.assignedGameId);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    db.prepare(`UPDATE products SET assigned_game_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
      validated.gameId,
      productId
    );
    logBusinessAudit({
      entityType: 'product_game_assignment',
      entityId: String(productId),
      action: 'update',
      summary: `Assigned game ID ${validated.gameId ?? 'none'} to product "${String(prod.name || productId)}"`,
      actorEmail: req.user!.email,
    });
    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
    res.json({ product: hydrateProduct(updated, true) });
  });

  // Admin Supabase Connection & Order Sync Status
  app.get('/api/admin/supabase/status', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const status = await checkSupabaseConnection();
    res.json(status);
  });

  app.get('/api/admin/supabase/orders/status', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const health = await getSupabaseOrdersHealth();
    res.json(health);
  });

  app.post('/api/admin/supabase/sync-orders', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const summary = await syncAllLocalOrdersToSupabase();
    res.json(summary);
  });

  // Admin Cart Unlock Monitoring & Settings
  app.get('/api/admin/cart-unlock/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getAdminCartUnlockOverview());
  });

  app.get('/api/admin/cart-unlock/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ settings: getCartUnlockSettings() });
  });

  app.put('/api/admin/cart-unlock/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      offerValidityHours?: number;
      applyDiscountToDelivery?: boolean;
      minGuaranteedRewardAfter7m?: number;
      maxRewardCap?: number | null;
      dinoCart3Plus700?: number;
      dinoCart3Plus1500?: number;
      dinoCart3Plus2500?: number;
    };
    if (body.offerValidityHours !== undefined) {
      const h = Number(body.offerValidityHours);
      if (!Number.isFinite(h) || h < 1 || h > 720) {
        res.status(400).json({ error: 'Offer validity must be between 1 and 720 hours.' });
        return;
      }
    }
    if (body.minGuaranteedRewardAfter7m !== undefined) {
      const m = Number(body.minGuaranteedRewardAfter7m);
      if (!Number.isFinite(m) || m < 0 || m > 5000) {
        res.status(400).json({ error: 'Minimum guaranteed reward must be between ₹0 and ₹5,000.' });
        return;
      }
    }
    if (body.maxRewardCap !== undefined && body.maxRewardCap !== null && String(body.maxRewardCap) !== '') {
      const cap = Number(body.maxRewardCap);
      if (!Number.isFinite(cap) || cap < 0 || cap > 50000) {
        res.status(400).json({ error: 'Maximum reward cap must be between ₹0 and ₹50,000.' });
        return;
      }
    }
    for (const [field, label] of [
      ['dinoCart3Plus700', '3+ Dress Cart Reward (700 score)'],
      ['dinoCart3Plus1500', '3+ Dress Cart Reward (1500 score)'],
      ['dinoCart3Plus2500', '3+ Dress Cart Reward (2500 score)'],
    ] as const) {
      if (body[field] !== undefined) {
        const v = Number(body[field]);
        if (!Number.isFinite(v) || v < 0 || v > 50000) {
          res.status(400).json({ error: `${label} must be between ₹0 and ₹50,000.` });
          return;
        }
      }
    }
    const settings = saveCartUnlockSettings(body);
    void mirrorAdminSettingsToSupabase(
      'zenze_cart_unlock_settings',
      settings as unknown as Record<string, unknown>
    );
    logBusinessAudit({
      entityType: 'cart_unlock_settings',
      entityId: 'zenze_cart_unlock_settings',
      action: 'update',
      summary: `Updated ZENZE UNLOCK settings (Validity: ${settings.offerValidityHours}h, Guaranteed 5:00: ₹${settings.minGuaranteedRewardAfter7m}, Cap: ${settings.maxRewardCap ?? 'none'}, Apply to Delivery: ${settings.applyDiscountToDelivery}, 3+ Cart Rewards: 700=₹${settings.dinoCart3Plus700} / 1500=₹${settings.dinoCart3Plus1500} / 2500=₹${settings.dinoCart3Plus2500})`,
      after: settings,
      actorEmail: req.user!.email,
    });
    res.json({ settings });
  });

  app.put('/api/admin/products/:id/unlock-discounts', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown> | undefined;
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const priceRow = db.prepare(`SELECT selling_price FROM product_pricing WHERE product_id = ?`).get(productId) as
      | { selling_price: number }
      | undefined;
    const sellingPrice = Math.max(0, Math.round(Number(priceRow?.selling_price ?? 0)));
    const b = (req.body || {}) as {
      tasksEnabled?: boolean;
      under2m?: number | string;
      between2And5m?: number | string;
      between4And5m?: number | string;
      between5And7m?: number | string;
      between5And6m?: number | string;
      between6And7m?: number | string;
      after7m?: number | string;
      dinoRewardEnabled?: boolean;
      discountAt700?: number | string;
      discountAt1500?: number | string;
      discountAt2500?: number | string;
      maxDiscount?: number | string | null;
    };
    const nextEnabled =
      b.dinoRewardEnabled !== undefined
        ? b.dinoRewardEnabled
          ? 1
          : 0
        : b.tasksEnabled !== undefined
          ? b.tasksEnabled
            ? 1
            : 0
          : Number(prod.tasks_enabled || 0);
    const sanitizeBand = (raw: unknown, label: string, fallback: number): { val: number; err?: string } => {
      if (raw === undefined || raw === null || raw === '') return { val: fallback };
      const num = Math.round(Number(raw));
      if (!Number.isFinite(num) || num < 0) return { val: 0, err: `${label} cannot be negative.` };
      if (sellingPrice > 0 && num > sellingPrice) {
        return { val: 0, err: `${label} (₹${num}) cannot exceed the product selling price (₹${sellingPrice}).` };
      }
      return { val: num };
    };
    const u2 = sanitizeBand(b.under2m, '0–2 min discount', Number(prod.unlock_discount_under_2m || 0));
    if (u2.err) { res.status(400).json({ error: u2.err }); return; }
    const b25 = sanitizeBand(b.between2And5m, '2–4 min discount', Number(prod.unlock_discount_2_to_5m || 0));
    if (b25.err) { res.status(400).json({ error: b25.err }); return; }
    const hasCombined45 =
      (b.between4And5m !== undefined && b.between4And5m !== null && b.between4And5m !== '') ||
      (b.between5And7m !== undefined && b.between5And7m !== null && b.between5And7m !== '');
    const raw45 =
      b.between4And5m !== undefined && b.between4And5m !== null && b.between4And5m !== ''
        ? b.between4And5m
        : b.between5And7m;
    const b56 = hasCombined45
      ? sanitizeBand(raw45, '4–5 min discount', Number(prod.unlock_discount_5_to_6m || 0))
      : sanitizeBand(b.between5And6m, '4–5 min discount', Number(prod.unlock_discount_5_to_6m || 0));
    if (b56.err) { res.status(400).json({ error: b56.err }); return; }
    const b67 = hasCombined45
      ? b56
      : sanitizeBand(b.between6And7m, '4–5 min discount', Number(prod.unlock_discount_6_to_7m || 0));
    if (b67.err) { res.status(400).json({ error: b67.err }); return; }
    const a7 = sanitizeBand(b.after7m, 'After 5 min / incomplete discount', Number(prod.unlock_discount_after_7m || 0));
    if (a7.err) { res.status(400).json({ error: a7.err }); return; }

    const d700 = sanitizeBand(b.discountAt700, 'Score 700 discount', Number(prod.dino_discount_700 ?? 70));
    if (d700.err) { res.status(400).json({ error: d700.err }); return; }
    const d1500 = sanitizeBand(b.discountAt1500, 'Score 1500 discount', Number(prod.dino_discount_1500 ?? 150));
    if (d1500.err) { res.status(400).json({ error: d1500.err }); return; }
    const d2500 = sanitizeBand(b.discountAt2500, 'Score 2500 discount', Number(prod.dino_discount_2500 ?? 250));
    if (d2500.err) { res.status(400).json({ error: d2500.err }); return; }
    let nextMaxCap: number | null =
      prod.dino_max_discount !== null && prod.dino_max_discount !== undefined && Number(prod.dino_max_discount) > 0
        ? Math.round(Number(prod.dino_max_discount))
        : null;
    if (b.maxDiscount !== undefined) {
      if (b.maxDiscount === null || b.maxDiscount === '') {
        nextMaxCap = null;
      } else {
        const capCheck = sanitizeBand(b.maxDiscount, 'Max discount limit', 250);
        if (capCheck.err) { res.status(400).json({ error: capCheck.err }); return; }
        nextMaxCap = capCheck.val > 0 ? capCheck.val : null;
      }
    }

    db.prepare(
      `UPDATE products
       SET tasks_enabled = ?,
           dino_reward_enabled = ?,
           dino_discount_700 = ?,
           dino_discount_1500 = ?,
           dino_discount_2500 = ?,
           dino_max_discount = ?,
           unlock_discount_under_2m = ?,
           unlock_discount_2_to_5m = ?,
           unlock_discount_5_to_6m = ?,
           unlock_discount_6_to_7m = ?,
           unlock_discount_after_7m = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextEnabled, nextEnabled, d700.val, d1500.val, d2500.val, nextMaxCap, u2.val, b25.val, b56.val, b67.val, a7.val, productId);

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
    res.json({ product: hydrateProduct(updated, true) });
  });

  app.get('/api/cart-unlock/run/:runToken', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const result = getCartUnlockRunByToken({
      runToken: String(req.params.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
    });
    if (!result.ok) {
      res.status(result.statusCode || 404).json({ error: result.error || 'Game session not found.' });
      return;
    }
    res.json({ run: result.run, session: result.session });
  });

  app.post('/api/cart-unlock/confirm-launch', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as { runToken?: string };
    const result = confirmCartUnlockLaunch({
      runToken: String(body.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to confirm game launch.',
        status: result.status,
      });
      return;
    }
    res.json({
      ok: true,
      alreadyActive: Boolean(result.alreadyActive),
      run: result.run,
      status: result.status,
    });
  });

  app.post('/api/cart-unlock/fail-launch', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as { runToken?: string; reason?: string };
    const result = failCartUnlockLaunch({
      runToken: String(body.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
      reason: body.reason ? String(body.reason).slice(0, 300) : null,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to cancel failed launch.' });
      return;
    }
    res.json({
      ok: true,
      ignoredBecauseActive: Boolean(result.ignoredBecauseActive),
      run: result.run,
      status: result.status,
    });
  });

  app.post('/api/cart-unlock/pause', optionalAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(410).json({
      error: 'Pause is disabled across all ZENZE games. Use EXIT GAME to return directly to your cart.',
    });
  });

  app.post('/api/cart-unlock/resume', optionalAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(410).json({
      error: 'Resume is disabled across all ZENZE games. Start a new game session if you have available game chances.',
    });
  });

  app.post('/api/cart-unlock/revive', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as { runToken?: string };
    const result = reviveCartUnlockRun({
      runToken: String(body.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to revive game session.',
        expired: Boolean(result.expired),
        reviveLimitReached: result.statusCode === 409 && String(result.error || '').includes('5/5'),
        run: result.run,
        status: result.status,
      });
      return;
    }
    res.json({
      run: result.run,
      status: result.status,
      reviveCount: result.run?.reviveCount ?? 0,
      maxRevives: result.run?.maxRevives ?? 5,
      revivesRemaining: result.run?.revivesRemaining ?? 0,
    });
  });

  const beaconTextParser = express.text({ type: 'text/plain', limit: '32kb' });

  app.post('/api/cart-unlock/abandon', beaconTextParser, optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    let parsedBody: { runToken?: string; sessionKey?: string } = {};
    if (req.body && typeof req.body === 'object') {
      parsedBody = req.body as { runToken?: string; sessionKey?: string };
    } else if (typeof req.body === 'string' && req.body.trim()) {
      try {
        parsedBody = JSON.parse(req.body) as { runToken?: string; sessionKey?: string };
      } catch {
        parsedBody = {};
      }
    }
    const rawHeaderKey = String(req.headers['x-zenze-task-session'] || '').trim();
    const bodySessionKey = String(parsedBody.sessionKey || '').trim();
    const sessionKey = rawHeaderKey || bodySessionKey || readCartUnlockSessionKey(req);
    const result = abandonCartUnlockRun({
      runToken: String(parsedBody.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to abandon game session.' });
      return;
    }
    res.json({ run: result.run, status: result.status });
  });

  app.post('/api/cart-unlock/complete', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as {
      runToken?: string;
      grandMeridianResult?: {
        enemiesDefeated?: number;
        heroHp?: number;
        ammoCollected?: number;
      } | null;
      dinoResult?: {
        score?: number;
        obstaclesCleared?: number;
        gemsCollected?: number;
        runElapsedMs?: number;
        endedReason?: 'collision' | 'completed' | 'exit';
      } | null;
    };
    const result = completeCartUnlockRun({
      runToken: String(body.runToken || ''),
      userId: req.user?.id ?? null,
      sessionKey,
      grandMeridianResult: body.grandMeridianResult ?? null,
      dinoResult: body.dinoResult ?? null,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to complete game session.' });
      return;
    }
    res.json({ run: result.run, status: result.status });
  });

  // -------------------- SURVIVAL SPRINT (Hardcore 3D, 50 Levels) --------------------
  ensureSurvivalSprintSchema();

  app.get('/api/survival-sprint/catalog', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const catalog = getSurvivalSprintPublicCatalog({
      userId: req.user?.id ?? null,
      sessionKey,
    });
    res.json({ sessionKey, ...catalog });
  });

  app.post('/api/survival-sprint/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as {
      cartId?: unknown;
      runToken?: unknown;
      levelNumber?: unknown;
    };
    const runToken = typeof body.runToken === 'string' && body.runToken.trim() ? body.runToken.trim() : null;
    const result = startSurvivalSprintAttempt({
      userId: req.user?.id ?? null,
      sessionKey,
      cartId: typeof body.cartId === 'string' ? body.cartId.trim() : null,
      runToken,
      levelNumber: Number(body.levelNumber || 1),
      skipDailyLimitForCartRun: Boolean(runToken),
    });
    if (!result.ok || !result.session) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to start SURVIVAL SPRINT.' });
      return;
    }
    res.json({ session: result.session });
  });

  app.post('/api/survival-sprint/fail', beaconTextParser, optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    let body: {
      sessionId?: unknown;
      sessionKey?: unknown;
      failReason?: unknown;
      stageReached?: unknown;
      collectiblesFound?: unknown;
    } = {};
    if (req.body && typeof req.body === 'object') {
      body = req.body as typeof body;
    } else if (typeof req.body === 'string' && req.body.trim()) {
      try {
        body = JSON.parse(req.body) as typeof body;
      } catch {
        body = {};
      }
    }
    const rawHeaderKey = String(req.headers['x-zenze-task-session'] || '').trim();
    const bodySessionKey = String(body.sessionKey || '').trim();
    const sessionKey = rawHeaderKey || bodySessionKey || readCartUnlockSessionKey(req);
    const result = failSurvivalSprintAttempt({
      sessionId: String(body.sessionId || ''),
      userId: req.user?.id ?? null,
      sessionKey,
      failReason: String(body.failReason || 'abandoned'),
      stageReached: Number(body.stageReached || 1),
      collectiblesFound: Number(body.collectiblesFound || 0),
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to record failure.' });
      return;
    }
    let cartUnlockRun = null;
    let cartUnlockStatus = null;
    if (result.timedOutVerified && result.runToken) {
      const finalized = finalizeTimedOutCartUnlockRun({
        runToken: result.runToken,
        userId: req.user?.id ?? null,
        sessionKey,
      });
      if (finalized.ok) {
        cartUnlockRun = finalized.run ?? null;
        cartUnlockStatus = finalized.status ?? null;
      }
    }
    res.json({
      attempt: result.attempt,
      timedOutVerified: Boolean(result.timedOutVerified),
      cartUnlockRun,
      cartUnlockStatus,
    });
  });

  app.post('/api/survival-sprint/revive', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as { sessionId?: unknown };
    const result = reviveSurvivalSprintAttempt({
      sessionId: String(body.sessionId || ''),
      userId: req.user?.id ?? null,
      sessionKey,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({
        error: result.error || 'Unable to revive in this session.',
        expired: Boolean(result.expired),
        reviveLimitReached: Boolean(result.reviveLimitReached),
        reviveCount: result.reviveCount,
        maxRevives: result.maxRevives ?? 5,
        revivesRemaining: result.revivesRemaining ?? 0,
      });
      return;
    }
    res.json({
      ok: true,
      attempt: result.attempt,
      reviveCount: result.reviveCount ?? 0,
      maxRevives: result.maxRevives ?? 5,
      revivesRemaining: result.revivesRemaining ?? 0,
      expiresAt: result.expiresAt,
    });
  });

  app.post('/api/survival-sprint/complete', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionKey = readCartUnlockSessionKey(req);
    const body = (req.body || {}) as {
      sessionId?: unknown;
      collectiblesFound?: unknown;
      puzzleSolved?: unknown;
      doorCodeEntered?: unknown;
      stageReached?: unknown;
      proofToken?: unknown;
    };
    const result = completeSurvivalSprintAttempt({
      sessionId: String(body.sessionId || ''),
      userId: req.user?.id ?? null,
      sessionKey,
      collectiblesFound: Number(body.collectiblesFound || 0),
      puzzleSolved: Boolean(body.puzzleSolved),
      doorCodeEntered: String(body.doorCodeEntered || ''),
      stageReached: Number(body.stageReached || 0),
      proofToken: typeof body.proofToken === 'string' ? body.proofToken : undefined,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to complete SURVIVAL SPRINT.' });
      return;
    }
    res.json({
      attempt: result.attempt,
      alreadyCompleted: Boolean(result.alreadyCompleted),
      rewardPointsEarned: Number(result.rewardPointsEarned || 0),
    });
  });

  app.get('/api/admin/survival-sprint/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getAdminSurvivalSprintOverview());
  });

  app.put('/api/admin/survival-sprint/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const current = getSurvivalSprintSettings();
    const updated = saveSurvivalSprintSettings({
      isEnabled: body.isEnabled !== undefined ? Boolean(body.isEnabled) : current.isEnabled,
      defaultTimeLimitSec:
        body.defaultTimeLimitSec !== undefined ? Number(body.defaultTimeLimitSec) : current.defaultTimeLimitSec,
      dailyAttemptLimit:
        body.dailyAttemptLimit !== undefined ? Number(body.dailyAttemptLimit) : current.dailyAttemptLimit,
      availabilityMode:
        body.availabilityMode === 'cart_only'
          ? 'cart_only'
          : body.availabilityMode === 'always'
            ? 'always'
            : current.availabilityMode,
      previewImageUrl:
        body.previewImageUrl !== undefined ? String(body.previewImageUrl || '') : current.previewImageUrl,
      showLeaderboardHint:
        body.showLeaderboardHint !== undefined ? Boolean(body.showLeaderboardHint) : current.showLeaderboardHint,
    });
    logBusinessAudit({
      entityType: 'survival_sprint_settings',
      entityId: 'zenze_survival_sprint_settings_v1',
      action: 'update',
      summary: `Updated SURVIVAL SPRINT settings (Enabled: ${updated.isEnabled}, Time: ${updated.defaultTimeLimitSec}s, Daily: ${updated.dailyAttemptLimit})`,
      after: updated,
      actorEmail: req.user!.email,
    });
    res.json({ settings: updated });
  });

  app.put('/api/admin/survival-sprint/levels/:levelNumber', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const levelNumber = Number(req.params.levelNumber);
    const body = (req.body || {}) as Record<string, unknown>;
    const result = updateSurvivalSprintLevel(levelNumber, {
      title: body.title !== undefined ? String(body.title) : undefined,
      difficulty: body.difficulty as any,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      timeLimitSec: body.timeLimitSec !== undefined ? Number(body.timeLimitSec) : undefined,
      rewardPoints: body.rewardPoints !== undefined ? Number(body.rewardPoints) : undefined,
      obstacleSpeedMult: body.obstacleSpeedMult !== undefined ? Number(body.obstacleSpeedMult) : undefined,
      themeKey: body.themeKey as any,
      description: body.description !== undefined ? String(body.description) : undefined,
    });
    if (!result.ok || !result.level) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to update level.' });
      return;
    }
    logBusinessAudit({
      entityType: 'survival_sprint_level',
      entityId: String(levelNumber),
      action: 'update',
      summary: `Updated SURVIVAL SPRINT Level ${levelNumber} ("${result.level.title}", ${result.level.difficulty}, active=${result.level.isActive})`,
      after: result.level,
      actorEmail: req.user!.email,
    });
    res.json({ level: result.level });
  });

  app.post('/api/admin/survival-sprint/test-session', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { levelNumber?: unknown };
    const lvlNum = Math.max(1, Math.min(50, Math.floor(Number(body.levelNumber || 1))));
    const level = getSurvivalSprintLevel(lvlNum);
    if (!level) {
      res.status(404).json({ error: `Level ${lvlNum} not found.` });
      return;
    }
    const doorCode = String(crypto.randomInt(1000, 10000));
    const now = new Date();
    res.json({
      session: {
        sessionId: `ss_admin_test_${crypto.randomBytes(6).toString('hex')}`,
        runToken: null,
        level,
        doorCode,
        completionNonce: 'admin_test',
        startedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + level.timeLimitSec * 1000).toISOString(),
        timeLimitSec: level.timeLimitSec,
        serverNow: now.toISOString(),
        dailyAttemptLimit: 999,
        usedToday: 0,
        remainingToday: 999,
        isAdminPreview: true,
      },
    });
  });

  // -------------------- Product Mystery Game Session Endpoints --------------------

  const resolveProductMysteryRequest = (req: AuthenticatedRequest) => {
    const prod = db
      .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
      .get(String(req.params.slug || '')) as Record<string, unknown> | undefined;
    if (!prod) return null;
    const headerKey = req.headers['x-zenze-task-session'];
    const bodyKey = typeof (req.body as { sessionKey?: string })?.sessionKey === 'string'
      ? (req.body as { sessionKey?: string }).sessionKey!.trim()
      : '';
    const queryKey = typeof req.query.sessionKey === 'string' ? req.query.sessionKey.trim() : '';
    const sessionKey =
      bodyKey || queryKey || (typeof headerKey === 'string' && headerKey.trim()) || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
    if (req.user?.id) {
      bindGuestMysterySessionToUser(sessionKey, req.user.id);
    }
    return { prod, productId: Number(prod.id), sessionKey };
  };

  const handleGetProductMysterySession = (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ session });
  };

  app.get('/api/products/:slug/tasks', optionalAuth, handleGetProductMysterySession);
  app.get('/api/products/:slug/mystery', optionalAuth, handleGetProductMysterySession);

  app.post('/api/products/:slug/mystery/:slotIndex/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (!Boolean(ctx.prod.tasks_enabled)) {
      res.status(403).json({ error: 'ZENZE UNLOCK is disabled for this product.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const timerCheck = assertCartUnlockMysteryRunActive(ctx.sessionKey);
    if (!timerCheck.ok) {
      res.status(timerCheck.statusCode || 403).json({ error: timerCheck.error, timerExpired: true });
      return;
    }
    const startRes = startMysterySlot({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (!startRes.ok) {
      res.status(startRes.statusCode || 403).json({ error: startRes.error || 'Complete the previous level to unlock this level.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: startRes.sessionKey || ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ started: true, session });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/hint', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const hintRes = revealMysterySlotHint({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (hintRes.error) {
      res.status(hintRes.statusCode || 400).json({ error: hintRes.error });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ...hintRes, session });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/action', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const timerCheck = assertCartUnlockMysteryRunActive(ctx.sessionKey);
    if (!timerCheck.ok) {
      res.status(timerCheck.statusCode || 403).json({ error: timerCheck.error, timerExpired: true });
      return;
    }
    const body = (req.body || {}) as { action?: string; payload?: Record<string, unknown> };
    const actionRes = performMysterySlotAction({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      action: String(body.action || ''),
      payload: body.payload && typeof body.payload === 'object' ? body.payload : (body as Record<string, unknown>),
      userId: req.user?.id ?? null,
    });
    if (!actionRes.ok) {
      res.status(actionRes.statusCode || 400).json({ error: actionRes.error || 'Invalid board move.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ...actionRes, session });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/submit', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (!Boolean(ctx.prod.tasks_enabled)) {
      res.status(403).json({ error: 'ZENZE UNLOCK is disabled for this product.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const timerCheck = assertCartUnlockMysteryRunActive(ctx.sessionKey);
    if (!timerCheck.ok) {
      res.status(timerCheck.statusCode || 403).json({ error: timerCheck.error, timerExpired: true });
      return;
    }
    const result = submitMysterySlotAnswer({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      body: (req.body || {}) as Record<string, unknown>,
      userId: req.user?.id ?? null,
    });
    if (result.statusCode && result.statusCode >= 400) {
      res.status(result.statusCode).json({ error: result.error || result.feedback });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({
      passed: result.passed,
      mechanismUnlocked: Boolean(result.mechanismUnlocked),
      feedback: result.feedback,
      session,
    });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/complete-stage', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (!Boolean(ctx.prod.tasks_enabled)) {
      res.status(403).json({ error: 'ZENZE UNLOCK is disabled for this product.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const result = completeUniqueMysteryStage({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      payload: (req.body || {}) as Record<string, unknown>,
      userId: req.user?.id ?? null,
    });
    if (!result.passed) {
      res.status(result.statusCode || 400).json({ error: result.error || result.feedback });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ passed: true, feedback: result.feedback, session });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/reset', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const resetRes = resetMysterySlot({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (!resetRes.ok) {
      res.status(resetRes.statusCode || 403).json({ error: resetRes.error || 'Complete the previous level to unlock this level.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ reset: true, session });
  });

  app.post('/api/products/:slug/mystery/:slotIndex/journal', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const body = (req.body || {}) as { title?: string; content?: string };
    const result = addPlayerMysteryJournalNote({
      sessionKey: ctx.sessionKey,
      targetType: 'product',
      targetId: ctx.productId,
      slotIndex,
      userId: req.user?.id ?? null,
      title: body.title,
      content: String(body.content || ''),
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to save journal note.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ok: true, entry: result.entry, session });
  });

  app.delete('/api/products/:slug/mystery/:slotIndex/journal/:noteId', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveProductMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const noteId = Number(req.params.noteId);
    if (!Number.isFinite(noteId) || noteId <= 0) {
      res.status(400).json({ error: 'Invalid journal note ID.' });
      return;
    }
    const result = deletePlayerMysteryJournalNote({
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
      noteId,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Unable to delete journal note.' });
      return;
    }
    const session = buildCustomerMysterySessionResponse({
      productRow: ctx.prod,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ok: true, session });
  });

  // -------------------- Stitch My Dress (Tailor Design) Mystery Endpoints --------------------

  const resolveTailorMysteryRequest = (req: AuthenticatedRequest) => {
    const designId = Number(req.params.id);
    const designRow = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
      .get(designId) as Record<string, unknown> | undefined;
    if (!designRow) return null;
    const headerKey = req.headers['x-zenze-task-session'];
    const bodyKey = typeof (req.body as { sessionKey?: string })?.sessionKey === 'string'
      ? (req.body as { sessionKey?: string }).sessionKey!.trim()
      : '';
    const queryKey = typeof req.query.sessionKey === 'string' ? req.query.sessionKey.trim() : '';
    const sessionKey =
      bodyKey || queryKey || (typeof headerKey === 'string' && headerKey.trim()) || `zk_td_${crypto.randomBytes(8).toString('hex')}`;
    if (req.user?.id) {
      bindGuestMysterySessionToUser(sessionKey, req.user.id);
    }
    return { designRow, designId, sessionKey };
  };

  const handleGetTailorMysterySession = (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ session });
  };

  app.get('/api/tailor-designs/:id/tasks', optionalAuth, handleGetTailorMysterySession);
  app.get('/api/tailor-designs/:id/mystery', optionalAuth, handleGetTailorMysterySession);

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/start', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const startRes = startMysterySlot({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (!startRes.ok) {
      res.status(startRes.statusCode || 403).json({ error: startRes.error || 'Complete the previous level to unlock this level.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: startRes.sessionKey || ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ started: true, session });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/hint', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const hintRes = revealMysterySlotHint({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (hintRes.error) {
      res.status(hintRes.statusCode || 400).json({ error: hintRes.error });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ...hintRes, session });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/action', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const body = (req.body || {}) as { action?: string; payload?: Record<string, unknown> };
    const actionRes = performMysterySlotAction({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      action: String(body.action || ''),
      payload: body.payload && typeof body.payload === 'object' ? body.payload : (body as Record<string, unknown>),
      userId: req.user?.id ?? null,
    });
    if (!actionRes.ok) {
      res.status(actionRes.statusCode || 400).json({ error: actionRes.error || 'Invalid board move.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ...actionRes, session });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/submit', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const result = submitMysterySlotAnswer({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      body: (req.body || {}) as Record<string, unknown>,
      userId: req.user?.id ?? null,
    });
    if (result.statusCode && result.statusCode >= 400) {
      res.status(result.statusCode).json({ error: result.error || result.feedback });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({
      passed: result.passed,
      mechanismUnlocked: Boolean(result.mechanismUnlocked),
      feedback: result.feedback,
      session,
    });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/complete-stage', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const result = completeUniqueMysteryStage({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      payload: (req.body || {}) as Record<string, unknown>,
      userId: req.user?.id ?? null,
    });
    if (!result.passed) {
      res.status(result.statusCode || 400).json({ error: result.error || result.feedback });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ passed: true, feedback: result.feedback, session });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/reset', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const resetRes = resetMysterySlot({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      userId: req.user?.id ?? null,
    });
    if (!resetRes.ok) {
      res.status(resetRes.statusCode || 403).json({ error: resetRes.error || 'Complete the previous level to unlock this level.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ reset: true, session });
  });

  app.post('/api/tailor-designs/:id/mystery/:slotIndex/journal', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const slotIndex = Number(req.params.slotIndex);
    if (!Number.isFinite(slotIndex) || slotIndex < 1 || slotIndex > 5) {
      res.status(400).json({ error: 'Invalid slot index (must be 1–5).' });
      return;
    }
    const body = (req.body || {}) as { title?: string; content?: string };
    const result = addPlayerMysteryJournalNote({
      sessionKey: ctx.sessionKey,
      targetType: 'tailor_design',
      targetId: ctx.designId,
      slotIndex,
      userId: req.user?.id ?? null,
      title: body.title,
      content: String(body.content || ''),
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Unable to save journal note.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ok: true, entry: result.entry, session });
  });

  app.delete('/api/tailor-designs/:id/mystery/:slotIndex/journal/:noteId', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const ctx = resolveTailorMysteryRequest(req);
    if (!ctx) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }
    const noteId = Number(req.params.noteId);
    if (!Number.isFinite(noteId) || noteId <= 0) {
      res.status(400).json({ error: 'Invalid journal note ID.' });
      return;
    }
    const result = deletePlayerMysteryJournalNote({
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
      noteId,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Unable to delete journal note.' });
      return;
    }
    const session = buildTailorDesignMysterySessionResponse({
      designRow: ctx.designRow,
      sessionKey: ctx.sessionKey,
      userId: req.user?.id ?? null,
    });
    res.json({ ok: true, session });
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

  function hydrateSimpleAdminOrder(o: Record<string, unknown>) {
    const orderId = Number(o.id);
    const sbItems = Array.isArray(o._supabaseItems) ? (o._supabaseItems as Array<Record<string, unknown>>) : [];
    const sbPayments = Array.isArray(o._supabasePayments)
      ? (o._supabasePayments as Array<Record<string, unknown>>)
      : [];
    const { _supabaseItems: _si, _supabasePayments: _sp, ...cleanOrder } = o;
    const localExists = Boolean(
      db.prepare(`SELECT 1 FROM orders WHERE order_number = ?`).get(String(cleanOrder.order_number || ''))
    );

    const localItems = localExists
      ? (db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(orderId) as Array<Record<string, unknown>>)
      : [];
    const items = sbItems.length > 0 && !localExists ? sbItems : localItems.length > 0 ? localItems : sbItems;
    const measurements = localExists
      ? (db.prepare(`SELECT * FROM measurements WHERE order_id = ? ORDER BY id ASC`).all(orderId) as Array<
          Record<string, unknown>
        >)
      : [];
    const customizations = localExists
      ? (db
          .prepare(`SELECT * FROM customization_requests WHERE order_id = ? ORDER BY id ASC`)
          .all(orderId) as Array<Record<string, unknown>>)
      : [];
    const returnReq = localExists
      ? (db
          .prepare(`SELECT * FROM return_requests WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
          .get(orderId) as Record<string, unknown> | undefined)
      : undefined;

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

    const payRow = localExists
      ? (db.prepare(`SELECT method FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`).get(orderId) as
          | { method: string }
          | undefined)
      : sbPayments[0]
        ? { method: String(sbPayments[0].method || 'cod') }
        : undefined;

    const parsedDeliveryAddress = (() => {
      try {
        return JSON.parse(String(o.delivery_address_json || '{}')) as Record<string, unknown>;
      } catch {
        return {} as Record<string, unknown>;
      }
    })();

    const notesSet = new Set<string>();
    for (const candidate of [
      parsedDeliveryAddress.notes,
      parsedDeliveryAddress.deliveryNotes,
      parsedDeliveryAddress.customerNotes,
      parsedDeliveryAddress.instructions,
    ]) {
      const txt = String(candidate || '').trim();
      if (txt) notesSet.add(txt);
    }
    for (const it of items) {
      const txt = String(it.customization_notes || '').trim();
      if (txt) notesSet.add(txt);
    }
    for (const m of measurements) {
      const txt = String(m.custom_notes || '').trim();
      if (txt) notesSet.add(txt);
    }
    for (const c of customizations) {
      const txt = String(c.special_instructions || '').trim();
      if (txt) notesSet.add(txt);
    }

    const itemsGross = items.reduce(
      (sum, it) => sum + Number(it.unit_price || 0) * Math.max(1, Number(it.quantity || 1)),
      0
    );
    const dressCostItemsSum = items.reduce(
      (sum, it) => sum + Number(it.dress_cost_unit || 0) * Math.max(1, Number(it.quantity || 1)),
      0
    );
    const deliveryChargeNum = Number(o.delivery_charge || 0);
    const originalDeliveryNum = Number(o.original_delivery_charge ?? deliveryChargeNum);
    const subtotalNum = Number(o.subtotal || 0);
    const computedDressPrice =
      dressCostItemsSum > 0
        ? dressCostItemsSum
        : subtotalNum > 0
          ? subtotalNum
          : Math.max(0, itemsGross - originalDeliveryNum);

    const orderSourceFields = cleanOrder;
    const rawLat = orderSourceFields.delivery_latitude ?? parsedDeliveryAddress.deliveryLatitude;
    const rawLng = orderSourceFields.delivery_longitude ?? parsedDeliveryAddress.deliveryLongitude;
    const parsedLat = rawLat !== null && rawLat !== undefined && String(rawLat).trim() !== '' ? Number(rawLat) : null;
    const parsedLng = rawLng !== null && rawLng !== undefined && String(rawLng).trim() !== '' ? Number(rawLng) : null;
    const hasValidCoords =
      parsedLat !== null &&
      parsedLng !== null &&
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180 &&
      !(parsedLat === 0 && parsedLng === 0);
    const rawAcc =
      orderSourceFields.delivery_location_accuracy_m ?? parsedDeliveryAddress.deliveryLocationAccuracyM;
    const parsedAcc =
      rawAcc !== null && rawAcc !== undefined && String(rawAcc).trim() !== '' ? Number(rawAcc) : null;
    const capturedAtStr = String(
      orderSourceFields.delivery_location_captured_at ??
        parsedDeliveryAddress.deliveryLocationCapturedAt ??
        ''
    ).trim();

    return {
      ...orderSourceFields,
      paymentMethod: String(orderSourceFields.payment_method || payRow?.method || 'COD').toUpperCase(),
      orderPricingType: String(orderSourceFields.order_pricing_type || 'normal'),
      customerIpAddress: normalizePublicIp(orderSourceFields.customer_ip_address) || '',
      deliveryIpAddress: String(
        orderSourceFields.delivery_ip_address || parsedDeliveryAddress.ipAddress || ''
      ),
      pickupLocationCoordinates: String(
        orderSourceFields.pickup_location_coordinates || parsedDeliveryAddress.pickupLocationCoordinates || ''
      ),
      deliveryLatitude: hasValidCoords ? parsedLat : null,
      deliveryLongitude: hasValidCoords ? parsedLng : null,
      deliveryLocationAccuracyM:
        hasValidCoords && parsedAcc !== null && Number.isFinite(parsedAcc) && parsedAcc >= 0
          ? parsedAcc
          : null,
      deliveryLocationCapturedAt: hasValidCoords && capturedAtStr ? capturedAtStr : null,
      deliveryAddress: parsedDeliveryAddress,
      deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(orderSourceFields),
      dressPrice: Math.round(computedDressPrice),
      customerNotes: Array.from(notesSet),
      items,
      measurements,
      customizations,
      statusHistory: localExists ? listOrderStatusHistory(orderId) : [],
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
  }

  app.get('/api/admin/simple-orders', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    evaluateAndApplyDelayedDeliveryBenefits();
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || '').trim();

    const sbResult = await fetchOrdersFromSupabase();
    let orders: Array<Record<string, unknown>>;
    if (sbResult.source === 'supabase') {
      orders = sbResult.orders.filter((o) => {
        if (statusFilter && statusFilter.toLowerCase() !== 'all') {
          if (String(o.order_status || '').toLowerCase() !== statusFilter.toLowerCase()) return false;
        }
        if (search) {
          const hay = [o.order_number, o.customer_name, o.customer_phone, o.customer_email]
            .map((v) => String(v || '').toLowerCase())
            .join(' ');
          if (!hay.includes(search)) return false;
        }
        return true;
      });
    } else {
      const conditions: string[] = [];
      const params: Array<string> = [];
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          `(LOWER(order_number) LIKE ? OR LOWER(customer_name) LIKE ? OR LOWER(customer_phone) LIKE ? OR LOWER(customer_email) LIKE ?)`
        );
        params.push(pattern, pattern, pattern, pattern);
      }
      if (statusFilter && statusFilter.toLowerCase() !== 'all') {
        conditions.push(`LOWER(order_status) = LOWER(?)`);
        params.push(statusFilter);
      }
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      orders = db
        .prepare(`SELECT * FROM orders ${whereSql} ORDER BY id DESC`)
        .all(...params) as Array<Record<string, unknown>>;
    }

    const hydrated = orders.map(hydrateSimpleAdminOrder);
    res.json({ orders: hydrated, returnPolicy: getReturnPolicyConfig(), orderSource: sbResult.source });
  });

  app.get('/api/admin/simple-orders/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    evaluateAndApplyDelayedDeliveryBenefits();
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const sbResult = await fetchOrdersFromSupabase();
    let row: Record<string, unknown> | undefined;
    if (sbResult.source === 'supabase') {
      row = sbResult.orders.find(
        (o) => Number(o.id) === orderId || Number(o.supabase_order_id) === orderId
      );
    }
    if (!row) {
      row = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    }
    if (!row) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({
      order: hydrateSimpleAdminOrder(row),
      returnPolicy: getReturnPolicyConfig(),
      orderSource: sbResult.source,
    });
  });

  app.put('/api/admin/orders/:id/simple-update', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const rawBody = (req.body || {}) as Record<string, unknown>;
    if (rawBody.orderNumber !== undefined || rawBody.order_number !== undefined) {
      res.status(400).json({
        error: 'Order number is permanent and cannot be modified.',
      });
      return;
    }
    if (
      rawBody.promisedDeliveryDeadline !== undefined ||
      rawBody.promised_delivery_deadline !== undefined ||
      rawBody.orderConfirmedAt !== undefined ||
      rawBody.order_confirmed_at !== undefined
    ) {
      res.status(400).json({
        error: 'Original order confirmation date and 7-day promised delivery deadline cannot be modified.',
      });
      return;
    }
    const body = rawBody as {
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
      const syncPaid = nextPaymentStatus === 'paid' && String(existing.payment_status) !== 'paid' ? 1 : 0;
      const syncPending = nextPaymentStatus === 'pending' && String(existing.payment_status) !== 'pending' ? 1 : 0;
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
      evaluateAndApplyDelayedDeliveryBenefits({ orderId });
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

    const refreshed = db
      .prepare(`SELECT order_number, order_status, payment_status, amount_paid, remaining_balance, delivered_at FROM orders WHERE id = ?`)
      .get(orderId) as
      | {
          order_number: string;
          order_status: string;
          payment_status: string;
          amount_paid: number;
          remaining_balance: number;
          delivered_at: string | null;
        }
      | undefined;
    if (refreshed) {
      void mirrorOrderStatusToSupabase(refreshed.order_number, {
        orderStatus: refreshed.order_status,
        paymentStatus: refreshed.payment_status,
        amountPaid: Number(refreshed.amount_paid || 0),
        remainingBalance: Number(refreshed.remaining_balance || 0),
        deliveredAt: refreshed.delivered_at,
      });
    }

    res.json({
      updated: true,
      orderStatus: nextOrderStatus,
      paymentStatus: nextPaymentStatus,
      statusHistory: listOrderStatusHistory(orderId),
    });
  });

  app.post('/api/admin/orders/:id/mark-delivery-refunded', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (String(existing.delivery_refund_status || '') !== 'eligible_for_refund') {
      res.status(400).json({ error: 'This order is not currently marked eligible for a delivery charge refund.' });
      return;
    }

    const refundAmount = Math.max(0, Number(existing.delivery_refund_eligible_amount || 0));
    const currentOrderStatus = String(existing.order_status || 'Order Confirmed');

    db.prepare(
      `UPDATE orders
       SET delivery_refund_status = 'refunded',
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(orderId);

    db.prepare(
      `INSERT INTO order_status_history (order_id, status, note, updated_by, created_at)
       VALUES (?, ?, ?, ?, datetime('now'))`
    ).run(
      orderId,
      currentOrderStatus,
      `7-Day Delivery Guarantee delay refund of ₹${Math.round(refundAmount)} marked as Refunded by Admin.`,
      req.user!.email
    );

    logBusinessAudit({
      entityType: 'order',
      entityId: String(existing.order_number),
      action: 'delivery_guarantee_refund_completed',
      summary: `Marked delayed delivery fee refund (₹${Math.round(refundAmount)}) as refunded.`,
      before: { deliveryRefundStatus: existing.delivery_refund_status },
      after: { deliveryRefundStatus: 'refunded', refundAmount },
      actorEmail: req.user!.email,
    });

    const updatedRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown>;
    res.json({
      updated: true,
      deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(updatedRow),
    });
  });

  app.put('/api/admin/orders/:id/ip-address', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const validation = validateOptionalUserIpAddress(body.ipAddress ?? body.deliveryIpAddress);
    if (validation.error) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const previousIp = String(existing.delivery_ip_address || '');
    const nextIp = validation.value;

    let nextAddrJson = String(existing.delivery_address_json || '{}');
    try {
      const parsed = JSON.parse(nextAddrJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const updatedAddr = { ...(parsed as Record<string, unknown>) };
        if (nextIp) {
          updatedAddr.ipAddress = nextIp;
        } else {
          delete updatedAddr.ipAddress;
        }
        nextAddrJson = JSON.stringify(updatedAddr);
      }
    } catch {
      // Keep original JSON untouched if malformed
    }

    db.prepare(
      `UPDATE orders
       SET delivery_ip_address = ?,
           delivery_address_json = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextIp, nextAddrJson, orderId);

    logBusinessAudit({
      entityType: 'order',
      entityId: String(existing.order_number),
      action: 'admin_order_ip_updated',
      summary: nextIp ? 'Authorized admin updated optional order IP address.' : 'Authorized admin cleared optional order IP address.',
      before: { deliveryIpAddress: previousIp },
      after: { deliveryIpAddress: nextIp },
      actorEmail: req.user!.email,
    });

    const updatedRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown>;
    res.json({
      updated: true,
      deliveryIpAddress: nextIp,
      order: hydrateSimpleAdminOrder(updatedRow),
    });
  });
}
