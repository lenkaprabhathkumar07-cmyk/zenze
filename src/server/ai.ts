import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiChatMessage,
  AiPendingOrderAction,
  AiProductDraft,
  Category,
  ChallengeDifficulty,
  CoreChallengeType,
  GameAbandonmentStat,
  ProductViewMedia,
  SmartPricingEvaluation,
  TaskGameRecord,
} from '../shared/types.ts';
import {
  AI_BATCH_CHALLENGE_SCHEMA,
  buildBatchFallbackChallenges,
  type GeneratedChallengeCandidate,
  validateAndSanitizeChallengeCandidate,
} from './gameEngine.ts';

const DEFAULT_CHAT_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_CHAT_MODEL = 'gemini-3.1-flash-lite';
const DEFAULT_WORKFLOW_MODEL = 'gemini-4-hydrogen';
const DEFAULT_FALLBACK_MODEL = 'gemini-3-flash-preview';
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_RETRIES = 2; // 1 initial attempt + max 2 retries (1s, 2s backoff)
const MODEL_CACHE_TTL_MS = 5 * 60 * 1000;
const CATALOG_CACHE_TTL_MS = 60 * 1000;
const TRANSIENT_HTTP_STATUSES = new Set([503, 429, 500, 502, 504]);

export type AdminAiWorkflow =
  | 'routine_chat'
  | 'product_vision'
  | 'product_fields'
  | 'caption_seo'
  | 'task_game_gen'
  | 'order_query'
  | 'order_action';

export interface AssistantMetrics {
  workflow: AdminAiWorkflow;
  model: string;
  ttftMs: number;
  totalMs: number;
  compactedHistory: boolean;
  attempts: number;
  retryCount: number;
}

export class GeminiConfigError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.name = 'GeminiConfigError';
    this.status = status;
  }
}

function getConfiguredModelNames(): {
  chatModel: string;
  workflowModel: string;
  fallbackModel: string;
  timeoutMs: number;
} {
  const rawChat = String(process.env.GEMINI_CHAT_MODEL || '').trim() || DEFAULT_CHAT_MODEL;
  const rawWorkflow = String(process.env.GEMINI_WORKFLOW_MODEL || '').trim() || DEFAULT_WORKFLOW_MODEL;
  const rawFallback = String(process.env.GEMINI_FALLBACK_MODEL || '').trim() || DEFAULT_FALLBACK_MODEL;
  const rawTimeout = Number(process.env.GEMINI_REQUEST_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(rawTimeout)
    ? Math.min(60000, Math.max(5000, Math.round(rawTimeout)))
    : DEFAULT_TIMEOUT_MS;
  return { chatModel: rawChat, workflowModel: rawWorkflow, fallbackModel: rawFallback, timeoutMs };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'Gemini API key is not connected. Add GEMINI_API_KEY in AI Studio Settings > Secrets to enable the AI Admin Assistant and screenshot proof verification.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface VerifiedModelMeta {
  name: string;
  supportedActions: string[];
}

let cachedModelVerification: {
  checkedAt: number;
  models: Map<string, VerifiedModelMeta>;
  chatModel: string;
  workflowModel: string;
  fallbackModel: string;
  warning?: string;
} | null = null;

let cachedCategorySnippet: {
  key: string;
  expiresAt: number;
  value: string;
} | null = null;

export function invalidateAiCatalogCache(): void {
  cachedCategorySnippet = null;
}

function isCompatibleGeminiModel(name: string, meta?: VerifiedModelMeta, requiresVision = false): boolean {
  const lower = name.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;
  if (lower.includes('1.5') || lower.includes('2.0')) return false;
  const disqualifiedTokens = [
    '-tts',
    '-image',
    'nano-banana',
    'lyria',
    'embedding',
    'live',
    'transcribe',
    'robotics',
    'aqa',
    'deep-research',
    'antigravity',
    'computer-use',
    'native-audio',
  ];
  if (disqualifiedTokens.some((tok) => lower.includes(tok))) return false;
  if (meta && meta.supportedActions.length > 0 && !meta.supportedActions.includes('generateContent')) {
    return false;
  }
  if (requiresVision) {
    return lower.includes('flash') || lower.includes('hydrogen') || lower.includes('pro');
  }
  return true;
}

async function listAvailableModelsSafe(ai: GoogleGenAI): Promise<Map<string, VerifiedModelMeta>> {
  const found = new Map<string, VerifiedModelMeta>();
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    const rawName = String(m.name || '').trim();
    if (!rawName) continue;
    const cleanName = rawName.replace(/^models\//, '');
    const supportedActions = Array.isArray(m.supportedActions) ? m.supportedActions.map((a) => String(a)) : [];
    found.set(cleanName, { name: cleanName, supportedActions });
  }
  return found;
}

async function resolveVerifiedModels(ai: GoogleGenAI): Promise<{
  chatModel: string;
  workflowModel: string;
  fallbackModel: string;
  modelsMap: Map<string, VerifiedModelMeta>;
  availableModels: string[];
  warning?: string;
}> {
  const {
    chatModel: requestedChat,
    workflowModel: requestedWorkflow,
    fallbackModel: requestedFallback,
  } = getConfiguredModelNames();
  const now = Date.now();
  if (cachedModelVerification && now - cachedModelVerification.checkedAt < MODEL_CACHE_TTL_MS) {
    return {
      chatModel: cachedModelVerification.chatModel,
      workflowModel: cachedModelVerification.workflowModel,
      fallbackModel: cachedModelVerification.fallbackModel,
      modelsMap: cachedModelVerification.models,
      availableModels: Array.from(cachedModelVerification.models.keys()),
      warning: cachedModelVerification.warning,
    };
  }

  try {
    const available = await listAvailableModelsSafe(ai);
    const warnings: string[] = [];

    const hasCompatible = (candidate: string, requiresVision = false) => {
      if (available.size === 0) return isCompatibleGeminiModel(candidate, undefined, requiresVision);
      const meta = available.get(candidate);
      return Boolean(meta && isCompatibleGeminiModel(candidate, meta, requiresVision));
    };

    const pickChat = (): string => {
      if (hasCompatible(requestedChat)) return requestedChat;
      if (hasCompatible(DEFAULT_CHAT_MODEL)) {
        warnings.push(`Configured GEMINI_CHAT_MODEL "${requestedChat}" unavailable/incompatible; using "${DEFAULT_CHAT_MODEL}".`);
        return DEFAULT_CHAT_MODEL;
      }
      const flashLite = Array.from(available.values()).find(
        (m) => m.name.includes('flash-lite') && isCompatibleGeminiModel(m.name, m)
      );
      if (flashLite) {
        warnings.push(`Configured GEMINI_CHAT_MODEL "${requestedChat}" unavailable; using "${flashLite.name}".`);
        return flashLite.name;
      }
      return FALLBACK_CHAT_MODEL;
    };

    const pickWorkflow = (): string => {
      if (hasCompatible(requestedWorkflow, true)) return requestedWorkflow;
      if (hasCompatible(DEFAULT_WORKFLOW_MODEL, true)) {
        warnings.push(`Configured GEMINI_WORKFLOW_MODEL "${requestedWorkflow}" unavailable/incompatible; using "${DEFAULT_WORKFLOW_MODEL}".`);
        return DEFAULT_WORKFLOW_MODEL;
      }
      const flash = Array.from(available.values()).find(
        (m) => (m.name.includes('hydrogen') || m.name.includes('flash')) && isCompatibleGeminiModel(m.name, m, true)
      );
      if (flash) {
        warnings.push(`Configured GEMINI_WORKFLOW_MODEL "${requestedWorkflow}" unavailable; using "${flash.name}".`);
        return flash.name;
      }
      return DEFAULT_FALLBACK_MODEL;
    };

    const pickFallback = (): string => {
      if (hasCompatible(requestedFallback, true)) return requestedFallback;
      if (hasCompatible(DEFAULT_FALLBACK_MODEL, true)) {
        warnings.push(`Configured GEMINI_FALLBACK_MODEL "${requestedFallback}" unavailable/incompatible; using "${DEFAULT_FALLBACK_MODEL}".`);
        return DEFAULT_FALLBACK_MODEL;
      }
      const alt = Array.from(available.values()).find((m) => isCompatibleGeminiModel(m.name, m, true));
      if (alt) {
        warnings.push(`Configured GEMINI_FALLBACK_MODEL "${requestedFallback}" unavailable; using "${alt.name}".`);
        return alt.name;
      }
      return FALLBACK_CHAT_MODEL;
    };

    const resolvedChat = pickChat();
    const resolvedWorkflow = pickWorkflow();
    const resolvedFallback = pickFallback();
    const warning = warnings.length > 0 ? warnings.join(' ') : undefined;

    if (warning) {
      console.warn('[ZENZE AI] Model verification note:', warning);
    }

    cachedModelVerification = {
      checkedAt: now,
      models: available,
      chatModel: resolvedChat,
      workflowModel: resolvedWorkflow,
      fallbackModel: resolvedFallback,
      warning,
    };

    return {
      chatModel: resolvedChat,
      workflowModel: resolvedWorkflow,
      fallbackModel: resolvedFallback,
      modelsMap: available,
      availableModels: Array.from(available.keys()),
      warning,
    };
  } catch {
    return {
      chatModel: requestedChat,
      workflowModel: requestedWorkflow,
      fallbackModel: requestedFallback,
      modelsMap: new Map(),
      availableModels: [],
    };
  }
}

function selectCompatibleFallback(
  primaryModel: string,
  models: {
    chatModel: string;
    workflowModel: string;
    fallbackModel: string;
    modelsMap: Map<string, VerifiedModelMeta>;
  },
  requiresVision: boolean
): string | null {
  const candidates = [
    models.fallbackModel,
    models.chatModel,
    'gemini-3.1-flash-lite',
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    models.workflowModel,
  ];
  for (const cand of candidates) {
    if (!cand || cand === primaryModel) continue;
    if (models.modelsMap.size === 0) {
      if (isCompatibleGeminiModel(cand, undefined, requiresVision)) return cand;
      continue;
    }
    const meta = models.modelsMap.get(cand);
    if (meta && isCompatibleGeminiModel(cand, meta, requiresVision)) {
      return cand;
    }
  }
  return null;
}

export async function getGeminiModelOverview(): Promise<{
  configured: boolean;
  chatModel: string;
  workflowModel: string;
  fallbackModel: string;
  timeoutMs: number;
  availableModels: string[];
  warning?: string;
}> {
  const cfg = getConfiguredModelNames();
  const hasKey = Boolean(String(process.env.GEMINI_API_KEY || '').trim());
  if (!hasKey) {
    return {
      configured: false,
      chatModel: cfg.chatModel,
      workflowModel: cfg.workflowModel,
      fallbackModel: cfg.fallbackModel,
      timeoutMs: cfg.timeoutMs,
      availableModels: [],
      warning: 'GEMINI_API_KEY is not configured in server secrets.',
    };
  }
  const ai = getGeminiClient();
  const verified = await resolveVerifiedModels(ai);
  return {
    configured: true,
    chatModel: verified.chatModel,
    workflowModel: verified.workflowModel,
    fallbackModel: verified.fallbackModel,
    timeoutMs: cfg.timeoutMs,
    availableModels: verified.availableModels.slice(0, 60),
    warning: verified.warning,
  };
}

function resolveLocalUploadToPart(imageUrl: string): { inlineData: { data: string; mimeType: string } } | null {
  const clean = String(imageUrl || '').trim();
  const isPublicDemo = clean.startsWith('/demo-products/');
  if (!clean.startsWith('/uploads/') && !clean.startsWith('/src/assets/') && !isPublicDemo) {
    return null;
  }
  const relPath = clean.replace(/^\/+/, '');
  const baseDir = isPublicDemo ? path.resolve(process.cwd(), 'public') : process.cwd();
  const fullPath = path.resolve(baseDir, relPath);
  if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
    return null;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mimeType =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : ext === '.gif'
          ? 'image/gif'
          : 'image/jpeg';
  const buf = fs.readFileSync(fullPath);
  return {
    inlineData: {
      data: buf.toString('base64'),
      mimeType,
    },
  };
}

export function createEmptyAiProductDraft(): AiProductDraft {
  return {
    name: '',
    department: 'Mens',
    productType: 'ready_to_ship',
    dressType: '',
    categoryId: null,
    categorySuggestion: '',
    fabricName: '',
    fabricComposition: '',
    fabricQuality: '',
    pattern: '',
    fitType: '',
    neckDesign: '',
    sleeveType: '',
    frontImageUrl: '',
    backImageUrl: '',
    extraImages: [],
    generatedViews: [],
    supplierName: '',
    supplierContact: '',
    wholesaleCost: null,
    deliveryCharge: null,
    packagingCharge: null,
    otherCharges: 0,
    companyProfit: null,
    normalPrice: null,
    tasksEnabled: false,
    taskCompletionPrice: null,
    pricingMismatchConfirmed: false,
    availableSizes: ['S', 'M', 'L', 'XL'],
    colors: [],
    stockPerSize: 10,
    description: '',
    productCaption: '',
    productHighlights: [],
    seoTitle: '',
    searchKeywords: '',
    productTags: [],
    styleTags: [],
    attachTaskIds: [],
    isPublished: true,
  };
}

export function buildStudioViewsFromPhotos(
  frontUrl: string,
  backUrl: string,
  garmentName = 'Garment'
): ProductViewMedia[] {
  const front = String(frontUrl || '').trim();
  const back = String(backUrl || '').trim() || front;
  if (!front && !back) return [];
  const primary = front || back;
  const reverse = back || primary;
  const labelName = garmentName.trim() || 'Garment';

  return [
    {
      slot: 'front',
      label: 'Front View',
      imageUrl: primary,
      sourceType: 'front_photo',
      isAiGenerated: false,
      caption: `${labelName} — Primary front presentation (from uploaded front photo).`,
      zoomScale: 1,
      objectPosition: '50% 35%',
    },
    {
      slot: 'back',
      label: 'Back View',
      imageUrl: reverse,
      sourceType: backUrl ? 'back_photo' : 'front_photo',
      isAiGenerated: false,
      caption: backUrl
        ? `${labelName} — Reverse rear presentation (from uploaded back photo).`
        : `${labelName} — Secondary frame (upload back photo for dedicated rear photography).`,
      zoomScale: 1,
      objectPosition: '50% 35%',
    },
    {
      slot: 'side',
      label: 'Side / Cut Focus',
      imageUrl: primary,
      sourceType: 'front_photo',
      isAiGenerated: false,
      caption: `Drape & silhouette framing derived from uploaded garment photography.`,
      zoomScale: 1.18,
      objectPosition: '78% 45%',
    },
    {
      slot: 'detail',
      label: 'Fabric & Collar Close-Up',
      imageUrl: primary,
      sourceType: 'front_photo',
      isAiGenerated: false,
      caption: `Close-up weave & collar inspection derived from uploaded garment photography.`,
      zoomScale: 1.48,
      objectPosition: '50% 24%',
    },
    {
      slot: 'showcase',
      label: 'Editorial Catalogue Crop',
      imageUrl: primary,
      sourceType: 'front_photo',
      isAiGenerated: false,
      caption: `Balanced catalogue frame derived from uploaded garment photography.`,
      zoomScale: 1.06,
      objectPosition: '50% 50%',
    },
    {
      slot: 'turntable',
      label: '360° Interactive Studio',
      imageUrl: primary,
      sourceType: 'front_photo',
      isAiGenerated: false,
      caption: `Interactive 360° inspection pairing front & back uploaded views.`,
      zoomScale: 1,
      objectPosition: '50% 35%',
    },
  ];
}

export function evaluateSmartPricing(draft: AiProductDraft): SmartPricingEvaluation {
  const wholesaleCost = Math.max(0, Number(draft.wholesaleCost ?? 0) || 0);
  const deliveryCharge = Math.max(0, Number(draft.deliveryCharge ?? 0) || 0);
  const packagingCharge = Math.max(0, Number(draft.packagingCharge ?? 0) || 0);
  const otherCharges = Math.max(0, Number(draft.otherCharges ?? 0) || 0);
  const companyProfit = Math.max(0, Number(draft.companyProfit ?? 0) || 0);

  // Direct operating expenses (wholesale + delivery + packaging + other) and Cost + Allocation target
  const totalInternalCost = Math.round(wholesaleCost + deliveryCharge + packagingCharge + otherCharges);
  const calculatedTargetPrice = Math.round(totalInternalCost + companyProfit);

  const enteredNormalPrice =
    draft.normalPrice !== null && draft.normalPrice !== undefined && Number(draft.normalPrice) > 0
      ? Math.round(Number(draft.normalPrice))
      : null;
  const enteredSpecialPrice =
    draft.tasksEnabled &&
    draft.taskCompletionPrice !== null &&
    draft.taskCompletionPrice !== undefined &&
    Number(draft.taskCompletionPrice) > 0
      ? Math.round(Number(draft.taskCompletionPrice))
      : null;

  const warnings: string[] = [];
  let hasMismatch = false;
  let hasLossRisk = false;

  if (enteredNormalPrice !== null && totalInternalCost > 0 && enteredNormalPrice < totalInternalCost) {
    hasLossRisk = true;
    warnings.push(
      `Loss warning: Normal selling price (₹${enteredNormalPrice}) is lower than direct operating cost (₹${totalInternalCost}).`
    );
  }

  if (enteredSpecialPrice !== null) {
    if (enteredNormalPrice !== null && enteredSpecialPrice >= enteredNormalPrice) {
      hasMismatch = true;
      warnings.push(
        `Special Task-Completion price (₹${enteredSpecialPrice}) should be lower than Normal price (₹${enteredNormalPrice}).`
      );
    }
    if (totalInternalCost > 0 && enteredSpecialPrice < totalInternalCost) {
      hasLossRisk = true;
      warnings.push(
        `Margin alert: Special Task-Completion price (₹${enteredSpecialPrice}) is below direct operating cost (₹${totalInternalCost}).`
      );
    }
  }

  return {
    wholesaleCost,
    deliveryCharge,
    packagingCharge,
    otherCharges,
    companyProfit,
    totalInternalCost,
    calculatedTargetPrice,
    enteredNormalPrice,
    enteredSpecialPrice,
    hasMismatch,
    hasLossRisk,
    warnings,
  };
}

export function computeDraftCompleteness(draft: AiProductDraft): {
  completionPercent: number;
  missingFields: string[];
} {
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: 'Product Name', ok: draft.name.trim().length >= 2 },
    { label: 'Department (Boys/Girls)', ok: draft.department === 'Mens' || draft.department === 'Womens' },
    { label: 'Dress Type', ok: draft.dressType.trim().length > 0 },
    { label: 'Fabric', ok: draft.fabricName.trim().length > 0 },
    { label: 'Front Photo', ok: draft.frontImageUrl.trim().length > 0 },
    { label: 'Back Photo', ok: draft.backImageUrl.trim().length > 0 },
    { label: 'Wholesale / Supplier', ok: draft.supplierName.trim().length > 0 },
    { label: 'Wholesale Cost', ok: draft.wholesaleCost !== null && draft.wholesaleCost >= 0 },
    { label: 'Delivery & Packaging', ok: draft.deliveryCharge !== null && draft.packagingCharge !== null },
    { label: 'Normal Selling Price', ok: draft.normalPrice !== null && draft.normalPrice > 0 },
    { label: 'Sizes & Colours', ok: draft.availableSizes.length > 0 && draft.colors.length > 0 },
  ];
  const doneCount = checks.filter((c) => c.ok).length;
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);
  const completionPercent = Math.round((doneCount / checks.length) * 100);
  return { completionPercent, missingFields };
}

export interface AssistantTurnInput {
  userMessage: string;
  uploadedImages: string[];
  currentDraft: AiProductDraft;
  history: AiChatMessage[];
  categories: Category[];
  availableTasks: TaskGameRecord[];
  recentOrders: Array<{
    id: number;
    orderNumber: string;
    customerName: string;
    totalAmount: number;
    orderPricingType: string;
    paymentStatus: string;
    orderStatus: string;
  }>;
  gameAnalytics?: GameAbandonmentStat[];
}

export interface AdminAiGameAction {
  actionType: 'generate_batch' | 'adjust_difficulty' | 'toggle_type' | 'analytics_report';
  coreType?: CoreChallengeType;
  count?: number;
  difficulty?: ChallengeDifficulty;
  timeLimitSec?: number;
  maxAttempts?: number;
  maxMoves?: number;
  enable?: boolean;
  reason?: string;
}

export interface AssistantTurnOutput {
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
  proposedGameAction?: AdminAiGameAction | null;
  clearDraftRequested?: boolean;
}

export interface StreamAssistantTurnOutput extends AssistantTurnOutput {
  metrics: AssistantMetrics;
}

function classifyAdminIntent(userMessage: string, uploadedImages: string[], draft: AiProductDraft): AdminAiWorkflow {
  if (uploadedImages.length > 0) {
    return 'product_vision';
  }
  const msg = userMessage.trim().toLowerCase();

  // Order action vs read-only order lookup
  const hasOrderRef = /\b(ord-[a-z0-9-]+|order\s*#?\d+|orders?\b|payment\s+status|mark\s+.*\b(delivered|shipped|packed|paid|cancelled|returned)|refund)/i.test(
    msg
  );
  if (hasOrderRef) {
    const wantsMutation =
      /\b(mark|set|update|change|cancel|refund|confirm|deliver|ship|pack|paid)\b/i.test(msg) &&
      !/\b(show|list|view|check|what|which|how many|status of|pending orders|recent orders)\b/i.test(msg);
    return wantsMutation ? 'order_action' : 'order_query';
  }

  // Tasks / games creation, batch generation, difficulty tuning, toggling, or abandonment analytics
  if (
    /\b(quiz|quizzes|word\s*(?:jumble|challenge|intelligence)|puzzle|mini-?game|games?|memory|image\s*reconstruction|colour|color\s*precision|number\s*intelligence|fashion\s*intelligence|style\s*opinion|referral|social\s*share|instagram\s*story|screenshot\s*task|create\s+a?\s*task|generate\s+.*\b(quiz|quizzes|game|games|challenge|challenges|puzzle|task)|attach\s+task|abandon(?:ing|ed|ment)?|difficult|easier|harder|expert|disable\s+.*\b(referral|game|challenge|task)|enable\s+.*\b(referral|game|challenge|task))\b/i.test(
      msg
    )
  ) {
    return 'task_game_gen';
  }

  // Captions / SEO copy generation
  if (/\b(caption|seo|highlights?|keywords?|tags?|product\s+description|write\s+description|copywriting)\b/i.test(msg)) {
    return 'caption_seo';
  }

  // General informational questions / editorial requests (without numbers/values to assign) stay on fast routine_chat
  const isInformationalOrEditorial =
    /^(how|what|why|when|where|which|can you|could you|explain|tell me|help|write\s+a\b|draft\s+a\b|give\s+me\b)\b/i.test(
      msg
    ) && !/₹|\d{2,}/.test(msg);
  if (isInformationalOrEditorial) {
    return 'routine_chat';
  }

  // Product onboarding / pricing / field extraction
  const hasProductSignals =
    /₹|\b(rs\.?|inr|wholesale|delivery\s+charge|packaging\s+charge|normal\s+price|special\s+price|selling\s+price|supplier|fabric|cotton|linen|silk|denim|sizes?\b|colour|color|stock|shirt|dress|kurta|kurti|hoodie|jacket|saree|lehenga|trouser|ready\s*to\s*ship|custom\s*stitch|upload|add\s+product|new\s+product)\b/i.test(
      msg
    );
  const draftInProgress = Boolean(draft.name || draft.frontImageUrl || draft.wholesaleCost || draft.normalPrice);
  if (hasProductSignals || (draftInProgress && msg.length > 18 && !msg.endsWith('?'))) {
    return 'product_fields';
  }

  return 'routine_chat';
}

function compactDraftForPrompt(draft: AiProductDraft): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (draft.name) out.name = draft.name;
  out.department = draft.department;
  out.productType = draft.productType;
  if (draft.dressType) out.dressType = draft.dressType;
  if (draft.categoryId) out.categoryId = draft.categoryId;
  if (draft.fabricName) out.fabricName = draft.fabricName;
  if (draft.fabricComposition) out.fabricComposition = draft.fabricComposition;
  if (draft.pattern) out.pattern = draft.pattern;
  if (draft.fitType) out.fitType = draft.fitType;
  if (draft.neckDesign) out.neckDesign = draft.neckDesign;
  if (draft.sleeveType) out.sleeveType = draft.sleeveType;
  if (draft.frontImageUrl) out.hasFrontPhoto = true;
  if (draft.backImageUrl) out.hasBackPhoto = true;
  if (draft.supplierName) out.supplierName = draft.supplierName;
  if (draft.wholesaleCost !== null) out.wholesaleCost = draft.wholesaleCost;
  if (draft.deliveryCharge !== null) out.deliveryCharge = draft.deliveryCharge;
  if (draft.packagingCharge !== null) out.packagingCharge = draft.packagingCharge;
  if (draft.companyProfit !== null) out.companyProfit = draft.companyProfit;
  if (draft.normalPrice !== null) out.normalPrice = draft.normalPrice;
  out.tasksEnabled = Boolean(draft.tasksEnabled);
  if (draft.tasksEnabled && draft.taskCompletionPrice !== null) out.taskCompletionPrice = draft.taskCompletionPrice;
  if (draft.colors.length > 0) out.colors = draft.colors.map((c) => c.name);
  if (draft.availableSizes.length > 0) out.availableSizes = draft.availableSizes;
  if (draft.attachTaskIds.length > 0) out.attachTaskIds = draft.attachTaskIds;
  return out;
}

function compactConversationHistory(history: AiChatMessage[]): {
  recentText: string;
  olderSummary: string;
  compacted: boolean;
} {
  const recentWindow = 6;
  if (history.length <= recentWindow) {
    const recentText = history
      .map(
        (m) =>
          `${m.role === 'user' ? 'Admin' : 'AI'}: ${m.content.slice(0, 420)}${
            m.imageUrls.length ? ` [${m.imageUrls.length} img]` : ''
          }`
      )
      .join('\n');
    return { recentText, olderSummary: '', compacted: false };
  }

  const older = history.slice(0, history.length - recentWindow);
  const recent = history.slice(-recentWindow);
  const olderHighlights = older
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Admin' : 'AI'}: ${m.content.replace(/\s+/g, ' ').slice(0, 95)}`)
    .join(' | ');

  const recentText = recent
    .map(
      (m) =>
        `${m.role === 'user' ? 'Admin' : 'AI'}: ${m.content.slice(0, 420)}${
          m.imageUrls.length ? ` [${m.imageUrls.length} img]` : ''
        }`
    )
    .join('\n');

  return {
    recentText,
    olderSummary: olderHighlights,
    compacted: true,
  };
}

function getCategoryPromptSnippet(categories: Category[]): string {
  const cacheKey = categories.map((c) => `${c.id}:${c.name}:${c.parentSection}`).join('|');
  const now = Date.now();
  if (cachedCategorySnippet && cachedCategorySnippet.key === cacheKey && cachedCategorySnippet.expiresAt > now) {
    return cachedCategorySnippet.value;
  }
  const value = categories.map((c) => `${c.id}:${c.name}(${c.parentSection})`).join(', ');
  cachedCategorySnippet = {
    key: cacheKey,
    expiresAt: now + CATALOG_CACHE_TTL_MS,
    value,
  };
  return value;
}

function extractGeminiHttpStatus(err: unknown, isTimeout = false): number {
  if (isTimeout) return 504;
  if (err instanceof GeminiConfigError) return err.status;
  const obj = err as { status?: unknown; statusCode?: unknown; code?: unknown; cause?: { status?: unknown } } | null;
  for (const cand of [obj?.status, obj?.statusCode, obj?.code, obj?.cause?.status]) {
    if (typeof cand === 'number' && cand >= 400 && cand <= 599) return cand;
  }
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (err instanceof Error && err.name === 'TimeoutError') return 504;
  if (lower.includes('504') || lower.includes('deadline_exceeded') || lower.includes('timed out') || lower.includes('timeout')) {
    return 504;
  }
  if (lower.includes('503') || lower.includes('service unavailable') || lower.includes('"status":"unavailable"') || lower.includes('unavailable')) {
    return 503;
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return 429;
  }
  if (lower.includes('502') || lower.includes('bad gateway') || lower.includes('econnreset') || lower.includes('fetch failed') || lower.includes('network')) {
    return 502;
  }
  if (lower.includes('500') || lower.includes('"status":"internal"') || lower.includes('internal error')) {
    return 500;
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api key')) return 503;
  if (lower.includes('404') || lower.includes('not found')) return 404;
  if (lower.includes('400') || lower.includes('invalid_argument')) return 400;
  if (lower.includes('abort') || lower.includes('cancel')) return 499;
  return 502;
}

function isTransientGeminiError(err: unknown, isTimeout = false): boolean {
  const status = extractGeminiHttpStatus(err, isTimeout);
  return TRANSIENT_HTTP_STATUSES.has(status);
}

function normalizeGeminiError(err: unknown, isTimeout = false): GeminiConfigError {
  if (err instanceof GeminiConfigError) return err;
  const status = extractGeminiHttpStatus(err, isTimeout);
  if (status === 499) {
    return new GeminiConfigError('AI generation was cancelled.', 499);
  }
  if (TRANSIENT_HTTP_STATUSES.has(status)) {
    return new GeminiConfigError('AI is temporarily busy. Please try again.', status);
  }
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('401') || lower.includes('403') || lower.includes('api key')) {
    return new GeminiConfigError('Gemini API authentication failed. Verify GEMINI_API_KEY in Secrets.', 503);
  }
  if (status === 404) {
    return new GeminiConfigError('Configured Gemini model is unavailable on this API project.', 404);
  }
  return new GeminiConfigError('AI is temporarily busy. Please try again.', status);
}

function getRetryBackoffMs(retryNumber: number): number {
  // Retry 1 -> ~1000ms, Retry 2 -> ~2000ms (+ slight jitter)
  const baseMs = retryNumber <= 1 ? 1000 : 2000;
  return baseMs + Math.floor(Math.random() * 140);
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function combineSignals(callerSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

/**
 * Extracts and streams decoded characters of the `"reply"` field live from a streamed JSON payload,
 * so structured workflows begin showing conversational tokens immediately.
 */
class IncrementalJsonReplyExtractor {
  private buffer = '';
  private mode: 'searching' | 'in_string' | 'done' = 'searching';
  private scanIdx = 0;
  private emitted = '';

  push(chunk: string): string {
    this.buffer += chunk;
    if (this.mode === 'done') return '';

    if (this.mode === 'searching') {
      const m = /"reply"\s*:\s*"/.exec(this.buffer);
      if (!m) return '';
      this.mode = 'in_string';
      this.scanIdx = m.index + m[0].length;
    }

    let delta = '';
    while (this.mode === 'in_string' && this.scanIdx < this.buffer.length) {
      const ch = this.buffer[this.scanIdx];
      if (ch === '"') {
        this.mode = 'done';
        break;
      }
      if (ch === '\\') {
        if (this.scanIdx + 1 >= this.buffer.length) break; // wait for next chunk
        const next = this.buffer[this.scanIdx + 1];
        if (next === 'u') {
          if (this.scanIdx + 5 >= this.buffer.length) break;
          const hex = this.buffer.slice(this.scanIdx + 2, this.scanIdx + 6);
          const code = Number.parseInt(hex, 16);
          delta += Number.isFinite(code) ? String.fromCharCode(code) : '';
          this.scanIdx += 6;
          continue;
        }
        const map: Record<string, string> = {
          '"': '"',
          '\\': '\\',
          '/': '/',
          n: '\n',
          r: '\r',
          t: '\t',
          b: '\b',
          f: '\f',
        };
        delta += map[next] ?? next;
        this.scanIdx += 2;
        continue;
      }
      delta += ch;
      this.scanIdx += 1;
    }

    if (delta) this.emitted += delta;
    return delta;
  }

  getFullJsonText(): string {
    return this.buffer;
  }

  hasEmittedAny(): boolean {
    return this.emitted.length > 0;
  }
}

function buildWorkflowSchema(workflow: AdminAiWorkflow) {
  if (workflow === 'caption_seo') {
    return {
      type: Type.OBJECT,
      properties: {
        reply: { type: Type.STRING, description: 'Concise summary of the generated product copy.' },
        draftUpdates: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            description: { type: Type.STRING, nullable: true },
            productCaption: { type: Type.STRING, nullable: true },
            productHighlights: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
            seoTitle: { type: Type.STRING, nullable: true },
            searchKeywords: { type: Type.STRING, nullable: true },
            productTags: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
            styleTags: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
          },
        },
      },
      required: ['reply'],
    };
  }

  if (workflow === 'task_game_gen') {
    return {
      type: Type.OBJECT,
      properties: {
        reply: { type: Type.STRING, description: 'Concise confirmation, insight, or summary for the Admin.' },
        proposedTask: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            title: { type: Type.STRING },
            kind: { type: Type.STRING, enum: ['task', 'game'] },
            taskType: {
              type: Type.STRING,
              enum: [
                'word_intelligence',
                'memory_intelligence',
                'image_reconstruction',
                'fashion_intelligence',
                'number_intelligence',
                'colour_precision',
                'social_share',
                'style_opinion',
                'referral_challenge',
                'quiz',
                'word_jumble',
                'puzzle',
                'screenshot_proof',
                'instagram_story',
                'custom_task',
              ],
            },
            description: { type: Type.STRING },
            instructions: { type: Type.STRING },
            question: { type: Type.STRING, nullable: true },
            options: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
            correctOptionIndex: { type: Type.INTEGER, nullable: true },
            scrambledWord: { type: Type.STRING, nullable: true },
            answer: { type: Type.STRING, nullable: true },
            hint: { type: Type.STRING, nullable: true },
            puzzlePrompt: { type: Type.STRING, nullable: true },
          },
          required: ['title', 'kind', 'taskType', 'description', 'instructions'],
        },
        proposedGameAction: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            actionType: {
              type: Type.STRING,
              enum: ['generate_batch', 'adjust_difficulty', 'toggle_type', 'analytics_report'],
            },
            coreType: {
              type: Type.STRING,
              nullable: true,
              enum: [
                'word_intelligence',
                'memory_intelligence',
                'image_reconstruction',
                'fashion_intelligence',
                'number_intelligence',
                'colour_precision',
                'social_share',
                'style_opinion',
                'referral_challenge',
              ],
            },
            count: { type: Type.INTEGER, nullable: true },
            difficulty: { type: Type.STRING, nullable: true, enum: ['medium'] },
            timeLimitSec: { type: Type.INTEGER, nullable: true },
            maxAttempts: { type: Type.INTEGER, nullable: true },
            maxMoves: { type: Type.INTEGER, nullable: true },
            enable: { type: Type.BOOLEAN, nullable: true },
            reason: { type: Type.STRING, nullable: true },
          },
          required: ['actionType'],
        },
        attachTaskIds: { type: Type.ARRAY, nullable: true, items: { type: Type.INTEGER } },
      },
      required: ['reply'],
    };
  }

  if (workflow === 'order_action') {
    return {
      type: Type.OBJECT,
      properties: {
        reply: {
          type: Type.STRING,
          description: 'Inform the Admin that they must click Confirm Update to authorize the order change.',
        },
        proposedOrderAction: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            orderNumber: { type: Type.STRING },
            actionType: { type: Type.STRING, enum: ['update_order_status', 'update_payment_status'] },
            proposedOrderStatus: { type: Type.STRING, nullable: true },
            proposedPaymentStatus: { type: Type.STRING, nullable: true },
            reason: { type: Type.STRING },
          },
          required: ['orderNumber', 'actionType', 'reason'],
        },
      },
      required: ['reply'],
    };
  }

  // product_vision / product_fields — keep schema flat & compact so Flash-Lite streams & completes rapidly
  return {
    type: Type.OBJECT,
    properties: {
      reply: { type: Type.STRING, description: 'Concise conversational reply to the Admin (1-3 sentences).' },
      draftUpdates: {
        type: Type.OBJECT,
        nullable: true,
        description: 'Include ONLY fields explicitly provided by Admin or clearly visible in photos.',
        properties: {
          name: { type: Type.STRING, nullable: true },
          department: { type: Type.STRING, nullable: true, enum: ['Mens', 'Womens'] },
          productType: { type: Type.STRING, nullable: true, enum: ['ready_to_ship', 'custom_stitching'] },
          dressType: { type: Type.STRING, nullable: true },
          categoryId: { type: Type.INTEGER, nullable: true },
          fabricName: { type: Type.STRING, nullable: true },
          pattern: { type: Type.STRING, nullable: true },
          fitType: { type: Type.STRING, nullable: true },
          neckDesign: { type: Type.STRING, nullable: true },
          sleeveType: { type: Type.STRING, nullable: true },
          supplierName: { type: Type.STRING, nullable: true },
          supplierContact: { type: Type.STRING, nullable: true },
          wholesaleCost: { type: Type.NUMBER, nullable: true },
          deliveryCharge: { type: Type.NUMBER, nullable: true },
          packagingCharge: { type: Type.NUMBER, nullable: true },
          otherCharges: { type: Type.NUMBER, nullable: true },
          companyProfit: { type: Type.NUMBER, nullable: true },
          normalPrice: { type: Type.NUMBER, nullable: true },
          tasksEnabled: { type: Type.BOOLEAN, nullable: true },
          taskCompletionPrice: { type: Type.NUMBER, nullable: true },
          pricingMismatchConfirmed: { type: Type.BOOLEAN, nullable: true },
          availableSizes: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
          colorNames: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
          stockPerSize: { type: Type.INTEGER, nullable: true },
        },
      },
    },
    required: ['reply'],
  };
}

const COLOR_HEX_MAP: Record<string, string> = {
  black: '#141413',
  white: '#F7F6F2',
  ivory: '#F3EFE4',
  cream: '#EFE8D8',
  beige: '#D8CEBE',
  navy: '#1B2845',
  blue: '#2B4C7E',
  maroon: '#8C1D2F',
  burgundy: '#6E1423',
  red: '#9E2A2B',
  green: '#2D4F3C',
  olive: '#5A6340',
  grey: '#6E7075',
  gray: '#6E7075',
  charcoal: '#2C2E33',
  brown: '#5C4033',
  pink: '#D896A0',
  gold: '#C5A059',
};

function sanitizeDraftUpdates(u: Record<string, unknown> | null | undefined): Partial<AiProductDraft> {
  const cleanUpdates: Partial<AiProductDraft> = {};
  if (!u || typeof u !== 'object') return cleanUpdates;

  if (typeof u.name === 'string' && u.name.trim()) cleanUpdates.name = u.name.trim();
  if (u.department === 'Mens' || u.department === 'Womens') cleanUpdates.department = u.department;
  if (u.productType === 'ready_to_ship' || u.productType === 'custom_stitching') {
    cleanUpdates.productType = u.productType;
  }
  if (typeof u.dressType === 'string' && u.dressType.trim()) cleanUpdates.dressType = u.dressType.trim();
  if (typeof u.categoryId === 'number' && u.categoryId > 0) cleanUpdates.categoryId = u.categoryId;
  if (typeof u.categorySuggestion === 'string' && u.categorySuggestion.trim()) {
    cleanUpdates.categorySuggestion = u.categorySuggestion.trim();
  }
  if (typeof u.fabricName === 'string' && u.fabricName.trim()) cleanUpdates.fabricName = u.fabricName.trim();
  if (typeof u.fabricComposition === 'string' && u.fabricComposition.trim()) {
    cleanUpdates.fabricComposition = u.fabricComposition.trim();
  }
  if (typeof u.pattern === 'string' && u.pattern.trim()) cleanUpdates.pattern = u.pattern.trim();
  if (typeof u.fitType === 'string' && u.fitType.trim()) cleanUpdates.fitType = u.fitType.trim();
  if (typeof u.neckDesign === 'string' && u.neckDesign.trim()) cleanUpdates.neckDesign = u.neckDesign.trim();
  if (typeof u.sleeveType === 'string' && u.sleeveType.trim()) cleanUpdates.sleeveType = u.sleeveType.trim();
  if (typeof u.supplierName === 'string' && u.supplierName.trim()) {
    cleanUpdates.supplierName = u.supplierName.trim();
  }
  if (typeof u.supplierContact === 'string' && u.supplierContact.trim()) {
    cleanUpdates.supplierContact = u.supplierContact.trim();
  }
  if (typeof u.wholesaleCost === 'number' && Number.isFinite(u.wholesaleCost)) {
    cleanUpdates.wholesaleCost = Math.max(0, u.wholesaleCost);
  }
  if (typeof u.deliveryCharge === 'number' && Number.isFinite(u.deliveryCharge)) {
    cleanUpdates.deliveryCharge = Math.max(0, u.deliveryCharge);
  }
  if (typeof u.packagingCharge === 'number' && Number.isFinite(u.packagingCharge)) {
    cleanUpdates.packagingCharge = Math.max(0, u.packagingCharge);
  }
  if (typeof u.otherCharges === 'number' && Number.isFinite(u.otherCharges)) {
    cleanUpdates.otherCharges = Math.max(0, u.otherCharges);
  }
  if (typeof u.companyProfit === 'number' && Number.isFinite(u.companyProfit)) {
    cleanUpdates.companyProfit = Math.max(0, u.companyProfit);
  }
  if (typeof u.normalPrice === 'number' && Number.isFinite(u.normalPrice)) {
    cleanUpdates.normalPrice = Math.max(0, u.normalPrice);
  }
  if (typeof u.tasksEnabled === 'boolean') {
    cleanUpdates.tasksEnabled = u.tasksEnabled;
  }
  if (typeof u.taskCompletionPrice === 'number' && Number.isFinite(u.taskCompletionPrice)) {
    cleanUpdates.taskCompletionPrice = Math.max(0, u.taskCompletionPrice);
  }
  if (typeof u.pricingMismatchConfirmed === 'boolean') {
    cleanUpdates.pricingMismatchConfirmed = u.pricingMismatchConfirmed;
  }
  if (Array.isArray(u.availableSizes) && u.availableSizes.length > 0) {
    cleanUpdates.availableSizes = u.availableSizes.map((s) => String(s).trim()).filter(Boolean);
  }
  if (Array.isArray(u.colors) && u.colors.length > 0) {
    cleanUpdates.colors = u.colors
      .map((c) => {
        const obj = c as { name?: string; hex?: string };
        return {
          name: String(obj.name || '').trim(),
          hex: /^#[0-9A-Fa-f]{6}$/.test(String(obj.hex || '')) ? String(obj.hex) : '#141413',
        };
      })
      .filter((c) => c.name.length > 0);
  } else if (Array.isArray(u.colorNames) && u.colorNames.length > 0) {
    cleanUpdates.colors = u.colorNames
      .map((raw) => String(raw || '').trim())
      .filter(Boolean)
      .map((name) => {
        const key = name.toLowerCase();
        const hex =
          COLOR_HEX_MAP[key] ||
          Object.entries(COLOR_HEX_MAP).find(([k]) => key.includes(k))?.[1] ||
          '#141413';
        return { name, hex };
      });
  }
  if (typeof u.stockPerSize === 'number' && Number.isFinite(u.stockPerSize)) {
    cleanUpdates.stockPerSize = Math.max(0, Math.round(u.stockPerSize));
  }
  if (typeof u.description === 'string' && u.description.trim()) cleanUpdates.description = u.description.trim();
  if (typeof u.productCaption === 'string' && u.productCaption.trim()) {
    cleanUpdates.productCaption = u.productCaption.trim();
  }
  if (Array.isArray(u.productHighlights) && u.productHighlights.length > 0) {
    cleanUpdates.productHighlights = u.productHighlights.map((h) => String(h).trim()).filter(Boolean);
  }
  if (typeof u.seoTitle === 'string' && u.seoTitle.trim()) cleanUpdates.seoTitle = u.seoTitle.trim();
  if (typeof u.searchKeywords === 'string' && u.searchKeywords.trim()) {
    cleanUpdates.searchKeywords = u.searchKeywords.trim();
  }
  if (Array.isArray(u.productTags) && u.productTags.length > 0) {
    cleanUpdates.productTags = u.productTags.map((t) => String(t).trim()).filter(Boolean);
  }
  if (Array.isArray(u.styleTags) && u.styleTags.length > 0) {
    cleanUpdates.styleTags = u.styleTags.map((t) => String(t).trim()).filter(Boolean);
  }
  if (Array.isArray(u.attachTaskIds)) {
    cleanUpdates.attachTaskIds = u.attachTaskIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
  }
  return cleanUpdates;
}

export async function streamAdminAssistantTurn(
  input: AssistantTurnInput,
  options?: {
    onDelta?: (chunk: string) => void;
    onReset?: () => void;
    onMeta?: (meta: { workflow: AdminAiWorkflow; model: string }) => void;
    signal?: AbortSignal;
  }
): Promise<StreamAssistantTurnOutput> {
  const startedAt = Date.now();
  const ai = getGeminiClient();
  const { timeoutMs } = getConfiguredModelNames();
  const models = await resolveVerifiedModels(ai);

  const workflow = classifyAdminIntent(input.userMessage, input.uploadedImages, input.currentDraft);
  const requiresVision = workflow === 'product_vision';
  const primaryModel = requiresVision ? models.workflowModel : models.chatModel;
  const fallbackModel = selectCompatibleFallback(primaryModel, models, requiresVision);

  options?.onMeta?.({ workflow, model: primaryModel });

  const { recentText, olderSummary, compacted } = compactConversationHistory(input.history);
  const { missingFields } = computeDraftCompleteness(input.currentDraft);
  const compactDraft = compactDraftForPrompt(input.currentDraft);

  let systemInstruction = '';
  let promptBody = '';

  if (workflow === 'routine_chat') {
    systemInstruction = `You are ZENZE AI Admin Assistant. Help the store owner quickly and concisely with garment onboarding, pricing, tasks/games, and store operations.
Rules:
- Reply in crisp, natural plain text (under 120 words unless asked for detail).
- Never claim to have updated order or payment status directly; instruct Admin that status updates require confirmation.`;
    promptBody = [
      olderSummary ? `Earlier summary: ${olderSummary}` : '',
      Object.keys(compactDraft).length > 1 ? `Active draft: ${JSON.stringify(compactDraft)} | Missing: ${missingFields.join(', ') || 'None'}` : '',
      recentText ? `Recent chat:\n${recentText}` : '',
      `Admin: ${input.userMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  } else if (workflow === 'order_query') {
    systemInstruction = `You are ZENZE AI Admin Assistant for order visibility. Answer accurately using ONLY the provided order records. Never invent order numbers or mark orders changed.`;
    promptBody = [
      `Recent orders (${input.recentOrders.length}): ${JSON.stringify(input.recentOrders.slice(0, 15))}`,
      recentText ? `Recent chat:\n${recentText}` : '',
      `Admin: ${input.userMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  } else if (workflow === 'order_action') {
    systemInstruction = `You are ZENZE AI Admin Assistant. Never mark an order Delivered, Paid, Cancelled, Shipped, or Returned on your own. Populate "proposedOrderAction" for the matching order number and ask the Admin to click "Confirm Update".`;
    promptBody = [
      `Recent orders: ${JSON.stringify(input.recentOrders.slice(0, 15))}`,
      recentText ? `Recent chat:\n${recentText}` : '',
      `Admin: ${input.userMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  } else if (workflow === 'caption_seo') {
    systemInstruction = `You are ZENZE luxury copywriter. Generate concise, editorial product description, caption, highlights (3-5 bullets), SEO title, keywords, and tags for the active draft.`;
    promptBody = [
      `Draft garment: ${JSON.stringify(compactDraft)}`,
      `Admin: ${input.userMessage}`,
    ].join('\n\n');
  } else if (workflow === 'task_game_gen') {
    systemInstruction = `You are ZENZE AI Admin Assistant managing the "ZENZE STYLE CHALLENGE" 9-game unlock system.
Available coreType values: word_intelligence, memory_intelligence, image_reconstruction, fashion_intelligence, number_intelligence, colour_precision, social_share, style_opinion, referral_challenge.
Rules:
- ALL challenges MUST strictly use "medium" difficulty (never easy/standard/expert) and ONLY general knowledge topics (countries, flags, capitals, international brands, Indian states, geography, monuments, science, space, sports, currencies, food, culture, history, technology, wildlife, movies, logical reasoning).
- STRICTLY FORBIDDEN: Never generate tailoring, stitching, dresses, clothing, fabrics, or fashion-related questions.
- If Admin asks to generate/create N challenges (e.g. "Create 10 new medium general-knowledge word challenges"), set proposedGameAction.actionType="generate_batch", coreType, count (1-25), and difficulty="medium".
- If Admin asks to tune difficulty/time/moves, keep difficulty="medium" and set sensible timeLimitSec/maxMoves/maxAttempts targeting ~60-75s gameplay.
- If Admin asks to enable/disable a game type, set proposedGameAction.actionType="toggle_type", coreType, enable=false/true.
- If Admin asks about abandonment or completion stats, set proposedGameAction.actionType="analytics_report" and summarize ONLY the real figures provided in Analytics.
- For single challenge creation & attaching to the active product draft, populate proposedTask with general-knowledge non-fashion content.`;
    promptBody = [
      `Active product: ${input.currentDraft.name || input.currentDraft.dressType || 'ZENZE Product'}`,
      `Existing tasks/games: ${JSON.stringify(input.availableTasks.slice(0, 15).map((t) => ({ id: t.id, title: t.title, type: t.taskType, active: t.isActive, difficulty: 'medium' })))}`,
      input.gameAnalytics ? `Game Analytics: ${JSON.stringify(input.gameAnalytics)}` : '',
      recentText ? `Recent chat:\n${recentText}` : '',
      `Admin: ${input.userMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  } else {
    // product_vision or product_fields
    const smartPricing = evaluateSmartPricing(input.currentDraft);
    const categoriesLine = getCategoryPromptSnippet(input.categories);
    systemInstruction = `You are ZENZE AI Admin Assistant onboarding products cleanly.
Rules:
1. Keep "reply" concise (1-3 short sentences, under 65 words).
2. For images, extract ONLY genuinely visible attributes (silhouette, sleeve, neckline, color, pattern). Never invent invisible facts (supplier, wholesale cost, fabric GSM).
3. Map Men's/Boys -> "Mens", Women's/Girls -> "Womens". Pick matching categoryId from categories list.
4. Smart Pricing: Default ZENZE structure is Wholesale ₹150, Packaging ₹50, Delivery ₹50, Company Allocation ₹50 (₹300 total internal), Normal ₹499, Task Special ₹350. Never overwrite entered normalPrice, taskCompletionPrice, or companyProfit; warn only if selling price is below direct cost or inverted.
5. Ask concisely ONLY for missing fields.`;
    promptBody = [
      `Categories: ${categoriesLine}`,
      `Draft: ${JSON.stringify(compactDraft)}`,
      smartPricing.totalInternalCost > 0 || smartPricing.enteredNormalPrice ? `Pricing: ${JSON.stringify(smartPricing)}` : '',
      `Missing: ${missingFields.join(', ') || 'None'}`,
      olderSummary ? `Earlier: ${olderSummary}` : '',
      recentText ? `Recent chat:\n${recentText}` : '',
      `Admin: ${input.userMessage || '(Uploaded garment images)'}`,
      `Return ONLY valid JSON: {"reply":"...","draftUpdates":{only changed/extracted keys from: name,department("Mens"|"Womens"),productType("ready_to_ship"|"custom_stitching"),dressType,categoryId(number),fabricName,pattern,fitType,neckDesign,sleeveType,supplierName,supplierContact,wholesaleCost(number),deliveryCharge(number),packagingCharge(number),otherCharges(number),companyProfit(number),normalPrice(number),taskCompletionPrice(number),pricingMismatchConfirmed(boolean),availableSizes(string[]),colorNames(string[]),stockPerSize(number)}}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [{ text: promptBody }];
  if (workflow === 'product_vision') {
    for (const imgUrl of input.uploadedImages.slice(0, 4)) {
      const imgPart = resolveLocalUploadToPart(imgUrl);
      if (imgPart) parts.push(imgPart);
    }
  }

  const isPlainTextStream = workflow === 'routine_chat' || workflow === 'order_query';
  const useStrictSchema =
    workflow === 'caption_seo' || workflow === 'task_game_gen' || workflow === 'order_action';
  const totalAttempts = MAX_RETRIES + 1;
  let retryCount = 0;
  let ttftMs = 0;
  let activeModel = primaryModel;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    retryCount = attempt - 1;
    // Retry 1 (attempt 2): retry primary model after ~1s backoff (unless 404).
    // Retry 2 (attempt 3): switch to verified compatible fallback model after ~2s backoff if primary kept failing.
    if (attempt === 3 && fallbackModel && fallbackModel !== activeModel) {
      activeModel = fallbackModel;
      options?.onMeta?.({ workflow, model: activeModel });
    }
    const thinkingLevel = activeModel.includes('flash-lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    let emittedAnyToken = false;
    const reqSignal = combineSignals(options?.signal, timeoutMs);

    try {
      const stream = await ai.models.generateContentStream({
        model: activeModel,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          maxOutputTokens: isPlainTextStream ? 700 : 1800,
          abortSignal: reqSignal,
          ...(isPlainTextStream
            ? {}
            : useStrictSchema
              ? {
                  responseMimeType: 'application/json',
                  responseSchema: buildWorkflowSchema(workflow),
                }
              : {
                  responseMimeType: 'application/json',
                }),
        },
      });

      if (isPlainTextStream) {
        let fullText = '';
        for await (const chunk of stream) {
          if (reqSignal.aborted) {
            throw new Error(options?.signal?.aborted ? 'Aborted' : 'Request timed out');
          }
          const delta = chunk.text || '';
          if (delta) {
            if (!emittedAnyToken) {
              emittedAnyToken = true;
              ttftMs = Date.now() - startedAt;
            }
            fullText += delta;
            options?.onDelta?.(delta);
          }
        }
        const totalMs = Date.now() - startedAt;
        if (!ttftMs) ttftMs = totalMs;
        console.info('[ZENZE AI]', {
          workflow,
          model: activeModel,
          ttftMs,
          responseTimeMs: totalMs,
          httpStatus: 200,
          retryCount,
        });
        return {
          reply: fullText.trim() || 'Ready whenever you are.',
          draftUpdates: {},
          proposedTask: null,
          proposedOrderAction: null,
          metrics: {
            workflow,
            model: activeModel,
            ttftMs,
            totalMs,
            compactedHistory: compacted,
            attempts: attempt,
            retryCount,
          },
        };
      }

      // Structured JSON stream with live reply extraction
      const extractor = new IncrementalJsonReplyExtractor();
      for await (const chunk of stream) {
        if (reqSignal.aborted) {
          throw new Error(options?.signal?.aborted ? 'Aborted' : 'Request timed out');
        }
        const textPart = chunk.text || '';
        if (textPart) {
          const replyDelta = extractor.push(textPart);
          if (replyDelta) {
            if (!emittedAnyToken) {
              emittedAnyToken = true;
              ttftMs = Date.now() - startedAt;
            }
            options?.onDelta?.(replyDelta);
          }
        }
      }

      const rawJson = extractor.getFullJsonText().trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        reply?: string;
        draftUpdates?: Record<string, unknown> | null;
        proposedTask?: AssistantTurnOutput['proposedTask'];
        proposedGameAction?: AdminAiGameAction | null;
        attachTaskIds?: number[] | null;
        proposedOrderAction?: {
          orderNumber: string;
          actionType: 'update_order_status' | 'update_payment_status';
          proposedOrderStatus?: string;
          proposedPaymentStatus?: string;
          reason: string;
        } | null;
      };

      const finalReply = String(parsed.reply || 'Draft updated. What would you like to configure next?').trim();
      if (!extractor.hasEmittedAny() && finalReply) {
        ttftMs = Date.now() - startedAt;
        options?.onDelta?.(finalReply);
      }

      const cleanUpdates = sanitizeDraftUpdates(parsed.draftUpdates);
      if (Array.isArray(parsed.attachTaskIds) && parsed.attachTaskIds.length > 0) {
        cleanUpdates.attachTaskIds = Array.from(
          new Set([
            ...(input.currentDraft.attachTaskIds || []),
            ...parsed.attachTaskIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0),
          ])
        );
      }

      let pendingAction: AiPendingOrderAction | null = null;
      if (parsed.proposedOrderAction && parsed.proposedOrderAction.orderNumber) {
        const targetOrder = input.recentOrders.find(
          (o) => o.orderNumber.toUpperCase() === parsed.proposedOrderAction!.orderNumber.trim().toUpperCase()
        );
        if (targetOrder) {
          pendingAction = {
            actionId: `ACT-${Date.now()}`,
            actionType: parsed.proposedOrderAction.actionType,
            orderId: targetOrder.id,
            orderNumber: targetOrder.orderNumber,
            customerName: targetOrder.customerName,
            currentOrderStatus: targetOrder.orderStatus,
            currentPaymentStatus: targetOrder.paymentStatus,
            proposedOrderStatus: parsed.proposedOrderAction.proposedOrderStatus || undefined,
            proposedPaymentStatus: parsed.proposedOrderAction.proposedPaymentStatus || undefined,
            reason: parsed.proposedOrderAction.reason,
            createdAt: new Date().toISOString(),
          };
        }
      }

      const totalMs = Date.now() - startedAt;
      if (!ttftMs) ttftMs = totalMs;
      console.info('[ZENZE AI]', {
        workflow,
        model: activeModel,
        ttftMs,
        responseTimeMs: totalMs,
        httpStatus: 200,
        retryCount,
      });

      return {
        reply: finalReply,
        draftUpdates: cleanUpdates,
        proposedTask: parsed.proposedTask || null,
        proposedOrderAction: pendingAction,
        proposedGameAction: parsed.proposedGameAction || null,
        metrics: {
          workflow,
          model: activeModel,
          ttftMs,
          totalMs,
          compactedHistory: compacted,
          attempts: attempt,
          retryCount,
        },
      };
    } catch (err) {
      if (options?.signal?.aborted) {
        console.info('[ZENZE AI]', {
          workflow,
          model: activeModel,
          responseTimeMs: Date.now() - startedAt,
          httpStatus: 499,
          retryCount,
        });
        throw new GeminiConfigError('AI generation was cancelled.', 499);
      }
      const isTimeoutErr = reqSignal.aborted || (err instanceof Error && err.name === 'TimeoutError');
      const httpStatus = extractGeminiHttpStatus(err, isTimeoutErr);
      const isMalformedJsonErr = err instanceof SyntaxError;
      const retryable = isTransientGeminiError(err, isTimeoutErr) || isMalformedJsonErr || (httpStatus === 404 && fallbackModel !== null);

      if (attempt < totalAttempts && retryable) {
        if (httpStatus === 404 && fallbackModel && fallbackModel !== activeModel) {
          activeModel = fallbackModel;
          options?.onMeta?.({ workflow, model: activeModel });
        }
        if (emittedAnyToken) {
          options?.onReset?.();
        }
        const backoffMs = getRetryBackoffMs(attempt);
        console.warn('[ZENZE AI Retry]', {
          workflow,
          model: activeModel,
          httpStatus,
          retryCount: attempt,
          backoffMs,
          responseTimeMs: Date.now() - startedAt,
        });
        await sleepAbortable(backoffMs, options?.signal).catch(() => {
          throw new GeminiConfigError('AI generation was cancelled.', 499);
        });
        continue;
      }

      const norm = normalizeGeminiError(err, isTimeoutErr);
      console.error('[ZENZE AI]', {
        workflow,
        model: activeModel,
        responseTimeMs: Date.now() - startedAt,
        httpStatus: norm.status,
        retryCount,
      });
      throw norm;
    }
  }

  throw new GeminiConfigError('AI is temporarily busy. Please try again.', 503);
}

export async function runAdminAssistantTurn(input: AssistantTurnInput): Promise<AssistantTurnOutput> {
  const result = await streamAdminAssistantTurn(input);
  return {
    reply: result.reply,
    draftUpdates: result.draftUpdates,
    proposedTask: result.proposedTask,
    proposedOrderAction: result.proposedOrderAction,
    proposedGameAction: result.proposedGameAction,
    clearDraftRequested: result.clearDraftRequested,
  };
}

export interface AiProofVerificationResult {
  matched: boolean;
  confidence: number;
  feedback: string;
  needsAdminReview: boolean;
}

export async function verifyTaskProofWithAi(params: {
  taskTitle: string;
  taskType: string;
  instructions: string;
  accountHandle?: string;
  proofImageUrl: string;
  submittedNote?: string;
}): Promise<AiProofVerificationResult> {
  const startedAt = Date.now();
  const ai = getGeminiClient();
  const { timeoutMs } = getConfiguredModelNames();
  const models = await resolveVerifiedModels(ai);
  const imgPart = resolveLocalUploadToPart(params.proofImageUrl);
  if (!imgPart) {
    return {
      matched: false,
      confidence: 0,
      feedback: 'Uploaded proof image could not be read from disk for inspection.',
      needsAdminReview: true,
    };
  }

  const primaryModel = models.workflowModel;
  const fallbackModel = selectCompatibleFallback(primaryModel, models, true);
  const totalAttempts = MAX_RETRIES + 1;
  let activeModel = primaryModel;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    const retryCount = attempt - 1;
    if (attempt === 3 && fallbackModel && fallbackModel !== activeModel) {
      activeModel = fallbackModel;
    }
    const reqSignal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await ai.models.generateContent({
        model: activeModel,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are verifying a customer's uploaded proof screenshot for a ZENZE brand task.
Task Title: ${params.taskTitle}
Task Type: ${params.taskType}
Instructions: ${params.instructions}
Expected Brand / Account Handle: ${params.accountHandle || 'ZENZE / @zenze.fashion'}
Customer Note: ${params.submittedNote || '(none)'}

Evaluate strictly and honestly:
- Does the uploaded screenshot genuinely match what is visible and satisfy the task instructions?
- If the screenshot is blurry, unrelated, clearly fake, or shows something else, set matched=false.
- If uncertain or ambiguous (e.g., partial crop or external story needing human check), set needsAdminReview=true.`,
              },
              imgPart,
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: activeModel.includes('flash-lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
          abortSignal: reqSignal,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matched: { type: Type.BOOLEAN },
              confidence: { type: Type.NUMBER, description: '0 to 1 confidence score' },
              feedback: { type: Type.STRING },
              needsAdminReview: { type: Type.BOOLEAN },
            },
            required: ['matched', 'confidence', 'feedback', 'needsAdminReview'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as Partial<AiProofVerificationResult>;
      const confidence = Math.max(0, Math.min(1, Number(parsed.confidence ?? 0) || 0));
      const matched = Boolean(parsed.matched);
      const needsAdminReview = Boolean(parsed.needsAdminReview) || (matched && confidence < 0.72);
      console.info('[ZENZE AI]', {
        workflow: 'proof_verification',
        model: activeModel,
        responseTimeMs: Date.now() - startedAt,
        httpStatus: 200,
        retryCount,
      });
      return {
        matched,
        confidence,
        feedback: String(parsed.feedback || 'AI inspection completed.'),
        needsAdminReview,
      };
    } catch (err) {
      const isTimeoutErr = reqSignal.aborted || (err instanceof Error && err.name === 'TimeoutError');
      const httpStatus = extractGeminiHttpStatus(err, isTimeoutErr);
      const retryable = isTransientGeminiError(err, isTimeoutErr) || err instanceof SyntaxError;
      if (attempt < totalAttempts && retryable) {
        if (httpStatus === 404 && fallbackModel && fallbackModel !== activeModel) {
          activeModel = fallbackModel;
        }
        const backoffMs = getRetryBackoffMs(attempt);
        console.warn('[ZENZE AI Retry]', {
          workflow: 'proof_verification',
          model: activeModel,
          httpStatus,
          retryCount: attempt,
          backoffMs,
          responseTimeMs: Date.now() - startedAt,
        });
        await sleepAbortable(backoffMs);
        continue;
      }
      const norm = normalizeGeminiError(err, isTimeoutErr);
      console.error('[ZENZE AI]', {
        workflow: 'proof_verification',
        model: activeModel,
        responseTimeMs: Date.now() - startedAt,
        httpStatus: norm.status,
        retryCount,
      });
      throw norm;
    }
  }

  throw new GeminiConfigError('AI is temporarily busy. Please try again.', 503);
}

export async function generateAiChallengesBatch(params: {
  coreType: CoreChallengeType;
  count: number;
  difficulty: ChallengeDifficulty;
  theme?: string;
}): Promise<{
  challenges: GeneratedChallengeCandidate[];
  usedAi: boolean;
  note: string;
}> {
  const targetCount = Math.max(1, Math.min(25, Math.round(params.count || 3)));
  const enforcedDifficulty: ChallengeDifficulty = 'medium';
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      challenges: buildBatchFallbackChallenges({
        count: targetCount,
        coreType: params.coreType,
        difficulty: enforcedDifficulty,
      }),
      usedAi: false,
      note: 'Generated from curated ZENZE general-knowledge challenge bank (connect GEMINI_API_KEY for live Gemini generation).',
    };
  }

  try {
    const ai = getGeminiClient();
    const { timeoutMs } = getConfiguredModelNames();
    const models = await resolveVerifiedModels(ai);
    const activeModel = models.chatModel;
    const reqSignal = AbortSignal.timeout(timeoutMs);

    const specInstruction =
      params.coreType === 'word_intelligence'
        ? 'Generate unique Medium general-knowledge words (countries, capitals, science, space, geography, landmarks, sports, wildlife, food, culture, technology, history, movies; answer MUST be single A-Z word between 6 and 12 characters, NO spaces/hyphens, plus hint and categoryClue). NO fashion/clothing/tailoring/fabric words.'
        : params.coreType === 'fashion_intelligence'
          ? 'Generate fair, engaging Medium general-knowledge quiz questions (countries, capitals, flags, Indian states, science, space, sports, currencies, monuments, wildlife, movies, culture, technology) with exactly 4 unique options and valid correctOptionIndex (0-3), plus categoryLabel and hint. STRICTLY NO fashion, clothing, tailoring, stitching, or fabric questions.'
          : params.coreType === 'number_intelligence'
            ? 'Generate fair Medium logical reasoning & non-trivial number pattern puzzles solvable in ~20s each. Include puzzlePrompt, sequence (array ending with "?"), exact integer answer, and hint. NO fashion references.'
            : 'Generate Medium 4x4 general-knowledge picture puzzle challenges (landmarks, space, geography, nature, science, culture) with refined title and description. NO fashion/clothing themes.';

    const response = await ai.models.generateContent({
      model: activeModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Generate ${targetCount} distinct MEDIUM difficulty general-knowledge challenges of type "${params.coreType}".${
                params.theme ? ` Focus theme: ${params.theme}.` : ''
              }\nStrictly forbid any tailoring, stitching, dresses, clothing, fabrics, or fashion topics.\nRequirements: ${specInstruction}`,
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: activeModel.includes('flash-lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
        abortSignal: reqSignal,
        responseMimeType: 'application/json',
        responseSchema: AI_BATCH_CHALLENGE_SCHEMA,
      },
    });

    const parsed = JSON.parse(response.text || '{}') as { challenges?: Array<Record<string, unknown>> };
    const validated: GeneratedChallengeCandidate[] = [];
    const seenKeys = new Set<string>();
    for (const raw of parsed.challenges || []) {
      const clean = validateAndSanitizeChallengeCandidate(raw, params.coreType, enforcedDifficulty);
      if (!clean) continue;
      const dedupeKey = String(clean.config.answer || clean.config.question || clean.title).toLowerCase();
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      validated.push(clean);
      if (validated.length >= targetCount) break;
    }

    if (validated.length < targetCount) {
      const backup = buildBatchFallbackChallenges({
        count: targetCount,
        coreType: params.coreType,
        difficulty: enforcedDifficulty,
      });
      for (const b of backup) {
        if (validated.length >= targetCount) break;
        const dk = String(b.config.answer || b.config.question || b.title).toLowerCase();
        if (!seenKeys.has(dk)) {
          seenKeys.add(dk);
          validated.push(b);
        }
      }
    }

    return {
      challenges: validated,
      usedAi: true,
      note: `Generated ${validated.length} validated Medium general-knowledge challenges via Gemini.`,
    };
  } catch (err) {
    console.warn('[ZENZE AI Batch Fallback]', err instanceof Error ? err.message : 'fallback');
    return {
      challenges: buildBatchFallbackChallenges({
        count: targetCount,
        coreType: params.coreType,
        difficulty: enforcedDifficulty,
      }),
      usedAi: false,
      note: 'Generated from curated ZENZE general-knowledge challenge bank (Gemini AI temporarily busy).',
    };
  }
}
