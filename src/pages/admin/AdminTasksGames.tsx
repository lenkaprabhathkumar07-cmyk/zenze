import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Edit3,
  Gamepad2,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type {
  AdminTaskSubmissionRecord,
  ChallengeDifficulty,
  CoreChallengeType,
  GameAbandonmentStat,
  Product,
  TaskGameConfig,
  TaskGameRecord,
  TaskGameType,
} from '../../shared/types';

interface Props {
  token: string;
  products: Product[];
  onRefresh: () => Promise<void> | void;
}

const CHALLENGE_TYPE_OPTIONS: Array<{
  value: CoreChallengeType;
  label: string;
  kind: 'task' | 'game';
  verMode: 'deterministic' | 'ai_vision' | 'admin_review';
  defaultEst: number;
  defaultLimit: number;
  defaultAttempts: number;
}> = [
  { value: 'word_intelligence', label: '01 · Word Intelligence (4 Words)', kind: 'game', verMode: 'deterministic', defaultEst: 65, defaultLimit: 240, defaultAttempts: 6 },
  { value: 'memory_intelligence', label: '02 · Memory Intelligence (4×5 Matrix)', kind: 'game', verMode: 'deterministic', defaultEst: 70, defaultLimit: 240, defaultAttempts: 2 },
  { value: 'image_reconstruction', label: '03 · Image Reconstruction (4×4 Sliding)', kind: 'game', verMode: 'deterministic', defaultEst: 70, defaultLimit: 300, defaultAttempts: 2 },
  { value: 'fashion_intelligence', label: '04 · General Knowledge Quiz (5 Questions)', kind: 'game', verMode: 'deterministic', defaultEst: 65, defaultLimit: 240, defaultAttempts: 5 },
  { value: 'number_intelligence', label: '05 · Logical & Number Reasoning (3 Puzzles)', kind: 'game', verMode: 'deterministic', defaultEst: 65, defaultLimit: 240, defaultAttempts: 5 },
  { value: 'colour_precision', label: '06 · Colour Precision (6 Rounds)', kind: 'game', verMode: 'deterministic', defaultEst: 65, defaultLimit: 240, defaultAttempts: 4 },
  { value: 'social_share', label: '07 · Social Share Verification', kind: 'task', verMode: 'ai_vision', defaultEst: 70, defaultLimit: 0, defaultAttempts: 3 },
  { value: 'style_opinion', label: '08 · World Knowledge Match (4 Rounds)', kind: 'task', verMode: 'deterministic', defaultEst: 65, defaultLimit: 240, defaultAttempts: 5 },
  { value: 'referral_challenge', label: '09 · Exclusive Client Referral', kind: 'task', verMode: 'deterministic', defaultEst: 70, defaultLimit: 0, defaultAttempts: 10 },
];

const APPROVED_CHALLENGE_ART = [
  { label: 'Taj Mahal Monument', url: '/challenge-art/taj-mahal.svg' },
  { label: 'Solar System & Planets', url: '/challenge-art/solar-system.svg' },
  { label: 'World Geography Compass', url: '/challenge-art/world-compass.svg' },
  { label: 'Himalayan Peaks', url: '/challenge-art/himalaya-peaks.svg' },
  { label: 'Eiffel Tower Paris', url: '/challenge-art/eiffel-paris.svg' },
  { label: 'Indian Wildlife Tiger', url: '/challenge-art/wildlife-tiger.svg' },
  { label: 'Science & Atom Lab', url: '/challenge-art/science-atom.svg' },
  { label: 'Olympic Flame & Sports', url: '/challenge-art/olympic-torch.svg' },
  { label: 'World Flags Atlas', url: '/challenge-art/world-flags.svg' },
  { label: 'Culinary Spices Heritage', url: '/challenge-art/culinary-spices.svg' },
  { label: 'World Cinema Reel', url: '/challenge-art/cinema-reel.svg' },
  { label: 'Global Currencies Vault', url: '/challenge-art/currency-vault.svg' },
];

function mapTypeToCore(taskType: TaskGameType): CoreChallengeType {
  switch (taskType) {
    case 'word_intelligence':
    case 'word_jumble':
      return 'word_intelligence';
    case 'memory_intelligence':
      return 'memory_intelligence';
    case 'image_reconstruction':
      return 'image_reconstruction';
    case 'fashion_intelligence':
    case 'quiz':
      return 'fashion_intelligence';
    case 'number_intelligence':
    case 'puzzle':
    case 'custom_game':
      return 'number_intelligence';
    case 'colour_precision':
      return 'colour_precision';
    case 'social_share':
    case 'instagram_follow':
    case 'instagram_story':
    case 'screenshot_proof':
    case 'custom_task':
      return 'social_share';
    case 'style_opinion':
    case 'product_review':
      return 'style_opinion';
    case 'referral_challenge':
    case 'referral':
      return 'referral_challenge';
    default:
      return 'fashion_intelligence';
  }
}

interface AnalyticsResponse {
  summary: {
    totalSessions: number;
    unlockedSessions: number;
    unlockRate: number;
    totalInstances: number;
    completedInstances: number;
  };
  games: GameAbandonmentStat[];
}

export function AdminTasksGames({ token, products, onRefresh }: Props) {
  const [subTab, setSubTab] = useState<'library' | 'assign' | 'reviews' | 'analytics'>('library');
  const [tasks, setTasks] = useState<TaskGameRecord[]>([]);
  const [submissions, setSubmissions] = useState<AdminTaskSubmissionRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Create / Edit Modal
  const [editingTask, setEditingTask] = useState<TaskGameRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<CoreChallengeType>('word_intelligence');
  const [difficulty, setDifficulty] = useState<ChallengeDifficulty>('medium');
  const [estimatedTimeSec, setEstimatedTimeSec] = useState<number>(65);
  const [timeLimitSec, setTimeLimitSec] = useState<number>(240);
  const [maxAttempts, setMaxAttempts] = useState<number>(6);
  const [maxMoves, setMaxMoves] = useState<number>(30);
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [expiresAt, setExpiresAt] = useState('');

  // Type-specific config fields
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('Paris, Tokyo, Canberra, Ottawa');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [categoryLabel, setCategoryLabel] = useState('');
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState('');
  const [puzzlePrompt, setPuzzlePrompt] = useState('');
  const [sequenceText, setSequenceText] = useState('6, 12, 20, 30, ?');
  const [unitLabel, setUnitLabel] = useState('');
  const [imageUrl, setImageUrl] = useState(APPROVED_CHALLENGE_ART[0].url);
  const [colourRounds, setColourRounds] = useState(6);
  const [accountHandle, setAccountHandle] = useState('@zenze.fashion');
  const [targetUrl, setTargetUrl] = useState('https://instagram.com/zenze.fashion');
  const [shareCaption, setShareCaption] = useState('');
  const [scenarioPrompt, setScenarioPrompt] = useState('');
  const [requiredQualifiedReferrals, setRequiredQualifiedReferrals] = useState(1);
  const [selectedProdIds, setSelectedProdIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  // AI Batch Generator Panel
  const [showAiBatch, setShowAiBatch] = useState(false);
  const [aiCoreType, setAiCoreType] = useState<CoreChallengeType>('word_intelligence');
  const [aiDifficulty, setAiDifficulty] = useState<ChallengeDifficulty>('medium');
  const [aiCount, setAiCount] = useState<number>(5);
  const [aiTheme, setAiTheme] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  // Product Assignment State
  const [assignProdId, setAssignProdId] = useState<number>(() => products[0]?.id || 0);
  const [assignTasksEnabled, setAssignTasksEnabled] = useState<boolean>(false);
  const [assignSpecialPrice, setAssignSpecialPrice] = useState<string>('');
  const [assignTaskIds, setAssignTaskIds] = useState<number[]>([]);
  const [quickToggleId, setQuickToggleId] = useState<number | null>(null);
  const [productSearchFilter, setProductSearchFilter] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, sRes, aRes] = await Promise.all([
        apiRequest<{ tasks: TaskGameRecord[] }>('/api/admin/tasks-games', { token }),
        apiRequest<{ submissions: AdminTaskSubmissionRecord[] }>('/api/admin/task-submissions', { token }),
        apiRequest<AnalyticsResponse>('/api/admin/game-analytics', { token }),
      ]);
      setTasks(tRes.tasks);
      setSubmissions(sRes.submissions);
      setAnalytics(aRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Tasks & Games.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const p = products.find((item) => item.id === assignProdId) || products[0];
    if (!p) return;
    setAssignProdId(p.id);
    setAssignTasksEnabled(Boolean(p.tasksEnabled));
    setAssignSpecialPrice(p.taskCompletionPrice ? String(p.taskCompletionPrice) : '');
    const assigned = tasks.filter((t) => t.assignedProductIds.includes(p.id)).map((t) => t.id);
    setAssignTaskIds(assigned);
  }, [assignProdId, products, tasks]);

  const applyDefaultsForType = (nextType: CoreChallengeType) => {
    setTaskType(nextType);
    const meta = CHALLENGE_TYPE_OPTIONS.find((o) => o.value === nextType);
    if (meta) {
      setEstimatedTimeSec(meta.defaultEst);
      setTimeLimitSec(meta.defaultLimit);
      setMaxAttempts(meta.defaultAttempts);
      setMaxMoves(nextType === 'image_reconstruction' ? 140 : 30);
    }
  };

  const openNewForm = () => {
    setEditingTask(null);
    setShowAiBatch(false);
    setTitle('');
    applyDefaultsForType('word_intelligence');
    setDifficulty('medium');
    setDescription('');
    setInstructions('');
    setIsActive(true);
    setExpiresAt('');
    setQuestion('');
    setOptionsText('Option A, Option B, Option C, Option D');
    setCorrectIdx(0);
    setCategoryLabel('');
    setAnswer('');
    setHint('');
    setPuzzlePrompt('');
    setSequenceText('6, 12, 20, 30, ?');
    setUnitLabel('');
    setImageUrl(APPROVED_CHALLENGE_ART[0].url);
    setColourRounds(6);
    setAccountHandle('@zenze.fashion');
    setTargetUrl('https://instagram.com/zenze.fashion');
    setShareCaption('');
    setScenarioPrompt('');
    setRequiredQualifiedReferrals(1);
    setSelectedProdIds([]);
    setShowForm(true);
  };

  const openEditForm = (t: TaskGameRecord) => {
    setEditingTask(t);
    setShowAiBatch(false);
    const mappedCore = mapTypeToCore(t.taskType);
    setTitle(t.title);
    setTaskType(mappedCore);
    setDifficulty('medium');
    setEstimatedTimeSec(Number(t.config.estimatedTimeSec || 65));
    setTimeLimitSec(Number(t.config.timeLimitSec ?? 240));
    setMaxAttempts(Number(t.config.maxAttempts || 5));
    setMaxMoves(Number(t.config.maxMoves || (mappedCore === 'image_reconstruction' ? 140 : 30)));
    setDescription(t.description);
    setInstructions(t.instructions);
    setIsActive(t.isActive);
    setExpiresAt(t.expiresAt ? t.expiresAt.slice(0, 10) : '');
    setQuestion(t.config.question || '');
    setOptionsText((t.config.options || []).join(', '));
    setCorrectIdx(Number(t.config.correctOptionIndex ?? 0));
    setCategoryLabel(t.config.categoryLabel || '');
    setAnswer(t.config.answer || '');
    setHint(t.config.hint || '');
    setPuzzlePrompt(t.config.puzzlePrompt || '');
    setSequenceText(Array.isArray(t.config.sequence) ? t.config.sequence.join(', ') : '6, 12, 20, 30, ?');
    setUnitLabel(t.config.unitLabel || '');
    setImageUrl(
      t.config.imageUrl && t.config.imageUrl.startsWith('/challenge-art/')
        ? t.config.imageUrl
        : APPROVED_CHALLENGE_ART[0].url
    );
    setColourRounds(Number(t.config.colourRounds || 6));
    setAccountHandle(t.config.accountHandle || '@zenze.fashion');
    setTargetUrl(t.config.targetUrl || '');
    setShareCaption(t.config.shareCaption || '');
    setScenarioPrompt(t.config.scenarioPrompt || '');
    setRequiredQualifiedReferrals(Number(t.config.requiredQualifiedReferrals || 1));
    setSelectedProdIds(t.assignedProductIds);
    setShowForm(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    const meta = CHALLENGE_TYPE_OPTIONS.find((o) => o.value === taskType) || CHALLENGE_TYPE_OPTIONS[0];
    const parsedSequence = sequenceText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((item) => (item === '?' ? '?' : Number.isFinite(Number(item)) ? Number(item) : item));

    const config: TaskGameConfig = {
      ...(editingTask?.config || {}),
      difficulty: 'medium',
      estimatedTimeSec: Number(estimatedTimeSec) || meta.defaultEst,
      timeLimitSec: Math.max(0, Number(timeLimitSec) || 0),
      maxAttempts: Math.max(1, Number(maxAttempts) || 1),
      maxMoves: Math.max(10, Number(maxMoves) || 30),
      categoryLabel: categoryLabel.trim() || undefined,
      question: question.trim() || undefined,
      options: optionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      correctOptionIndex: Number(correctIdx) || 0,
      answer: answer.trim() || undefined,
      hint: hint.trim() || undefined,
      puzzlePrompt: puzzlePrompt.trim() || undefined,
      sequence: taskType === 'number_intelligence' ? parsedSequence : undefined,
      unitLabel: unitLabel.trim() || undefined,
      imageUrl: taskType === 'image_reconstruction' ? imageUrl : undefined,
      gridSize: taskType === 'image_reconstruction' ? 4 : taskType === 'memory_intelligence' ? 5 : undefined,
      colourRounds: taskType === 'colour_precision' ? Math.max(4, Math.min(8, Number(colourRounds) || 6)) : undefined,
      accountHandle: accountHandle.trim() || undefined,
      targetUrl: targetUrl.trim() || undefined,
      shareCaption: shareCaption.trim() || undefined,
      scenarioPrompt: scenarioPrompt.trim() || undefined,
      requiredQualifiedReferrals: taskType === 'referral_challenge' ? Math.max(1, Number(requiredQualifiedReferrals) || 1) : undefined,
    };

    try {
      const payload = {
        title: title.trim(),
        kind: meta.kind,
        taskType,
        description: description.trim(),
        instructions: instructions.trim(),
        verificationMode: meta.verMode,
        config,
        isActive,
        expiresAt: expiresAt ? `${expiresAt}T23:59:59Z` : null,
        assignedProductIds: selectedProdIds,
      };
      if (editingTask) {
        await apiRequest(`/api/admin/tasks-games/${editingTask.id}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        setStatusMsg(`Updated challenge "${title}".`);
      } else {
        await apiRequest('/api/admin/tasks-games', {
          method: 'POST',
          token,
          body: payload,
        });
        setStatusMsg(`Created challenge "${title}".`);
      }
      setShowForm(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAiBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{
        createdTasks: TaskGameRecord[];
        usedAi: boolean;
        note: string;
      }>('/api/admin/tasks-games/ai-generate', {
        method: 'POST',
        token,
        body: {
          coreType: aiCoreType,
          difficulty: aiDifficulty,
          count: Math.max(1, Math.min(20, Number(aiCount) || 5)),
          theme: aiTheme.trim() || undefined,
          saveImmediately: true,
        },
      });
      setStatusMsg(
        `${res.note} Added ${res.createdTasks.length} validated ${aiDifficulty} challenges to your active pool.`
      );
      setShowAiBatch(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI challenge generation failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleToggleActive = async (t: TaskGameRecord) => {
    await apiRequest(`/api/admin/tasks-games/${t.id}`, {
      method: 'PUT',
      token,
      body: { isActive: !t.isActive },
    });
    await loadData();
  };

  const handleDeleteTask = async (id: number) => {
    await apiRequest(`/api/admin/tasks-games/${id}`, { method: 'DELETE', token });
    await loadData();
  };

  const handleSaveProductAssign = async () => {
    if (!assignProdId) return;
    const targetProd = products.find((item) => item.id === assignProdId);
    const specialNum = assignSpecialPrice ? Number(assignSpecialPrice) : 0;
    if (assignTasksEnabled) {
      if (!Number.isFinite(specialNum) || specialNum <= 0) {
        setErrorMsg('Enter a valid Special Challenge Unlock Price (> ₹0) when Tasks & Games are enabled.');
        return;
      }
      if (targetProd && specialNum >= targetProd.priceBreakdown.unitTotal) {
        setErrorMsg('Special Challenge Unlock Price must be lower than the product normal price.');
        return;
      }
    }
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/api/admin/products/${assignProdId}/tasks`, {
        method: 'POST',
        token,
        body: {
          tasksEnabled: assignTasksEnabled,
          taskCompletionPrice: assignTasksEnabled ? specialNum : null,
          taskIds: assignTasksEnabled ? assignTaskIds : [],
        },
      });
      setStatusMsg(
        assignTasksEnabled
          ? 'Enabled Tasks & Games, special challenge price, and linked challenge pool for this product.'
          : 'Disabled Tasks & Games for this product. Storefront will show normal price only.'
      );
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign tasks.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleProductTasks = async (prod: Product, nextEnabled: boolean) => {
    const defaultSpecial =
      prod.taskCompletionPrice && prod.taskCompletionPrice < prod.priceBreakdown.unitTotal
        ? prod.taskCompletionPrice
        : Math.min(350, Math.max(1, prod.priceBreakdown.unitTotal - 50));
    setQuickToggleId(prod.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/api/admin/products/${prod.id}/tasks`, {
        method: 'POST',
        token,
        body: {
          tasksEnabled: nextEnabled,
          taskCompletionPrice: nextEnabled ? defaultSpecial : null,
          taskIds: nextEnabled
            ? tasks.filter((t) => t.isActive).map((t) => t.id)
            : [],
        },
      });
      setStatusMsg(
        nextEnabled
          ? `Enabled Tasks & Games (${formatINR(defaultSpecial)}) for "${prod.name}".`
          : `Disabled Tasks & Games for "${prod.name}".`
      );
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle Tasks & Games.');
    } finally {
      setQuickToggleId(null);
    }
  };

  const handleReviewSubmission = async (
    subId: number,
    status: 'Approved' | 'Rejected',
    targetType?: 'product' | 'tailor_design'
  ) => {
    await apiRequest(`/api/admin/task-submissions/${subId}/review`, {
      method: 'POST',
      token,
      body: {
        status,
        targetType,
        notes: status === 'Approved' ? 'Verified & approved by ZENZE Admin.' : 'Proof did not satisfy task criteria.',
      },
    });
    await loadData();
  };

  const pendingReviewsCount = submissions.filter((s) => s.status === 'Admin Review').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">ZENZE STYLE CHALLENGE Studio</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Configure all 9 interactive challenges, generate validated AI variations, and monitor abandonment rates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowForm(false);
              setShowAiBatch((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white rounded-md cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#8C1D2F]" />
            <span>AI Batch Generate</span>
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Challenge</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        {[
          { id: 'library' as const, label: `All Challenges (${tasks.length})` },
          { id: 'assign' as const, label: 'Product Special Price & Pool' },
          {
            id: 'reviews' as const,
            label: `Proof Reviews${pendingReviewsCount > 0 ? ` (${pendingReviewsCount})` : ''}`,
          },
          { id: 'analytics' as const, label: 'Abandonment & Analytics' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs">
          {statusMsg}
        </div>
      )}

      {/* AI Batch Generator Drawer */}
      {showAiBatch && (
        <form
          onSubmit={handleGenerateAiBatch}
          className="p-5 rounded-xl border border-[#8C1D2F]/40 bg-white dark:bg-[#16161A] space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8C1D2F]" />
              <h3 className="font-display text-lg font-semibold">AI Batch Challenge Generator</h3>
            </div>
            <button type="button" onClick={() => setShowAiBatch(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Generate verified general knowledge word, quiz, logical number pattern, or picture puzzle challenges automatically linked to unlocked products.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Challenge Type</label>
              <select
                value={aiCoreType}
                onChange={(e) => setAiCoreType(e.target.value as CoreChallengeType)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="word_intelligence">Word Intelligence</option>
                <option value="fashion_intelligence">General Knowledge Quiz</option>
                <option value="number_intelligence">Logical &amp; Number Reasoning</option>
                <option value="image_reconstruction">Picture Puzzle</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Difficulty</label>
              <select
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as ChallengeDifficulty)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="medium">Medium</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Count (1–20)</label>
              <input
                type="number"
                min={1}
                max={20}
                value={aiCount}
                onChange={(e) => setAiCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">GK Topic (optional)</label>
              <input
                type="text"
                value={aiTheme}
                onChange={(e) => setAiTheme(e.target.value)}
                placeholder="e.g. World Capitals, Space Exploration, Indian States"
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={aiGenerating}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#8C1D2F] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {aiGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{aiGenerating ? 'Generating Validated Pool...' : 'Generate & Save Batch'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Create / Edit Challenge Drawer */}
      {showForm && (
        <form
          onSubmit={handleSaveTask}
          className="p-5 rounded-xl border border-[#8C1D2F]/40 bg-white dark:bg-[#16161A] space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">
              {editingTask ? `Edit ${editingTask.title}` : 'Create New Style Challenge'}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Challenge Type</label>
              <select
                value={taskType}
                onChange={(e) => applyDefaultsForType(e.target.value as CoreChallengeType)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                {CHALLENGE_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Difficulty Tier</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as ChallengeDifficulty)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="medium">Medium</option>
              </select>
            </div>
          </div>

          {/* Timing & Attempt Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Est. Time (sec)</label>
              <input
                type="number"
                min={10}
                value={estimatedTimeSec}
                onChange={(e) => setEstimatedTimeSec(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Time Limit (0=none)</label>
              <input
                type="number"
                min={0}
                value={timeLimitSec}
                onChange={(e) => setTimeLimitSec(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Attempts</label>
              <input
                type="number"
                min={1}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Moves (Board)</label>
              <input
                type="number"
                min={20}
                value={maxMoves}
                onChange={(e) => setMaxMoves(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Expiry Date</label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Short Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Customer Instructions</label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>

          {/* Type-Specific Settings */}
          {taskType === 'fashion_intelligence' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div className="md:col-span-3">
                <label className="block font-medium mb-1">General Knowledge Question</label>
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Leave blank to draw 5 medium questions from the GK bank"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Category Label</label>
                <input
                  type="text"
                  value={categoryLabel}
                  onChange={(e) => setCategoryLabel(e.target.value)}
                  placeholder="e.g. Geography, Science, History"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block font-medium mb-1">Options (comma-separated)</label>
                <input
                  type="text"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Correct Option Index (0–3)</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={correctIdx}
                  onChange={(e) => setCorrectIdx(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          )}

          {taskType === 'word_intelligence' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div>
                <label className="block font-medium mb-1">Target GK Word (optional)</label>
                <input
                  type="text"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Leave blank to draw 4 words from GK bank"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Knowledge Clue</label>
                <input
                  type="text"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  placeholder="e.g. Largest ocean on Earth"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          )}

          {taskType === 'number_intelligence' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div className="md:col-span-4">
                <label className="block font-medium mb-1">Sequence Prompt</label>
                <input
                  type="text"
                  value={puzzlePrompt}
                  onChange={(e) => setPuzzlePrompt(e.target.value)}
                  placeholder="Leave blank to draw dynamically from pattern pool"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Sequence (comma-separated, end with ?)</label>
                <input
                  type="text"
                  value={sequenceText}
                  onChange={(e) => setSequenceText(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Exact Numeric Answer</label>
                <input
                  type="text"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="e.g. 82"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Unit Label</label>
                <input
                  type="text"
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="e.g. mm"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          )}

          {taskType === 'image_reconstruction' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div>
                <label className="block font-medium mb-1">Approved General-Knowledge Artwork</label>
                <select
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                >
                  {APPROVED_CHALLENGE_ART.map((img) => (
                    <option key={img.url} value={img.url}>
                      {img.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] shrink-0">
                  <SmartImage src={imageUrl} alt="Puzzle preview" className="w-full h-full object-cover" />
                </div>
                <span className="text-[11px] text-[#6B6862]">
                  4×4 solvable sliding matrix with move-history verification.
                </span>
              </div>
            </div>
          )}

          {taskType === 'colour_precision' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div>
                <label className="block font-medium mb-1">Calibration Rounds (2–8)</label>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={colourRounds}
                  onChange={(e) => setColourRounds(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div className="flex items-center text-[11px] text-[#6B6862]">
                Swatches tighten ΔE tolerance each round according to difficulty tier.
              </div>
            </div>
          )}

          {taskType === 'social_share' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div>
                <label className="block font-medium mb-1">Official Brand Handle</label>
                <input
                  type="text"
                  value={accountHandle}
                  onChange={(e) => setAccountHandle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Default Share Caption</label>
                <input
                  type="text"
                  value={shareCaption}
                  onChange={(e) => setShareCaption(e.target.value)}
                  placeholder="Optional custom share caption"
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          )}

          {taskType === 'style_opinion' && (
            <div className="text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <label className="block font-medium mb-1">World Knowledge Match Prompt</label>
              <input
                type="text"
                value={scenarioPrompt}
                onChange={(e) => setScenarioPrompt(e.target.value)}
                placeholder="e.g. Which famous monument sits beside the Yamuna River in Agra?"
                className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
              />
            </div>
          )}

          {taskType === 'referral_challenge' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
              <div>
                <label className="block font-medium mb-1">Required Qualified Friends</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={requiredQualifiedReferrals}
                  onChange={(e) => setRequiredQualifiedReferrals(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div className="flex items-center text-[11px] text-[#6B6862]">
                Self-referrals and duplicate device clicks are automatically filtered out.
              </div>
            </div>
          )}

          <div className="space-y-1.5 text-xs">
            <label className="block font-medium">Assign to Products:</label>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {products.map((p) => {
                const picked = selectedProdIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setSelectedProdIds((prev) =>
                        picked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                      )
                    }
                    className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                      picked
                        ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#8C1D2F] dark:border-[#8C1D2F]'
                        : 'border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  >
                    {picked ? '✓ ' : ''}
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span>Active in Random 6-from-9 Engine</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-md bg-[#8C1D2F] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Challenge'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading ZENZE Style Challenges...</span>
        </div>
      ) : subTab === 'library' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((t) => {
            const core = mapTypeToCore(t.taskType);
            return (
              <div
                key={t.id}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Gamepad2 className="w-4 h-4 text-[#8C1D2F]" />
                      <h4 className="font-semibold text-sm">{t.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(t)}
                      className={`px-2 py-0.5 text-[11px] rounded font-medium cursor-pointer ${
                        t.isActive
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          : 'bg-[#F3F4F6] text-[#4B5563]'
                      }`}
                    >
                      {t.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">{t.description || t.instructions}</p>
                  <div className="text-[11px] text-[#6B6862] flex flex-wrap gap-1.5 font-mono-tabular">
                    <span className="uppercase">{core.replace(/_/g, ' ')}</span>
                    <span>· {t.config.difficulty || 'medium'}</span>
                    <span>· {t.verificationMode.replace(/_/g, ' ')}</span>
                    <span>· {t.assignedProductIds.length} products</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC]/60 dark:border-[#27272C]/60">
                  <button
                    type="button"
                    onClick={() => openEditForm(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(t.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : subTab === 'assign' ? (
        <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Select Product</label>
              <select
                value={assignProdId}
                onChange={(e) => setAssignProdId(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Normal: {formatINR(p.priceBreakdown.unitTotal)}) · {p.tasksEnabled ? 'Tasks ON' : 'Tasks OFF'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Apply Tasks &amp; Games?</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTasksEnabled(false)}
                  className={`px-3 py-2 rounded-md border text-left flex items-center gap-2 cursor-pointer ${
                    !assignTasksEnabled
                      ? 'border-[#141413] bg-[#FAF9F7] dark:border-[#F5F3EE] dark:bg-[#0E0E10] font-semibold'
                      : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                  }`}
                >
                  <input type="radio" readOnly checked={!assignTasksEnabled} className="accent-[#141413]" />
                  <span>NO – Disable</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAssignTasksEnabled(true)}
                  className={`px-3 py-2 rounded-md border text-left flex items-center gap-2 cursor-pointer ${
                    assignTasksEnabled
                      ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                      : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                  }`}
                >
                  <input type="radio" readOnly checked={assignTasksEnabled} className="accent-[#8C1D2F]" />
                  <span>YES – Enable</span>
                </button>
              </div>
            </div>
          </div>

          {assignTasksEnabled ? (
            <>
              <div className="max-w-sm text-xs">
                <label className="block font-medium text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
                  Special Challenge Unlock Price (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  value={assignSpecialPrice}
                  onChange={(e) => setAssignSpecialPrice(e.target.value)}
                  placeholder="e.g. 350"
                  className="w-full px-3 py-2.5 rounded-md border border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] font-mono-tabular"
                />
              </div>

              <div className="space-y-2 text-xs">
                <div className="font-medium">
                  Eligible Challenge Pool (server draws 6 distinct types per customer session):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {tasks.map((t) => {
                    const picked = assignTaskIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setAssignTaskIds((prev) =>
                            picked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                          )
                        }
                        className={`p-3 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer ${
                          picked
                            ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]'
                            : 'border-[#E8E4DC] dark:border-[#27272C]'
                        }`}
                      >
                        <div>
                          <div className="font-medium">{t.title}</div>
                          <div className="text-[11px] text-[#6B6862]">
                            {mapTypeToCore(t.taskType).replace(/_/g, ' ')} {!t.isActive ? '· (Disabled)' : ''}
                          </div>
                        </div>
                        {picked && <Check className="w-4 h-4 text-[#8C1D2F] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs text-[#6B6862] dark:text-[#A39F97]">
              Tasks &amp; Games are disabled for this product. Customers see only the normal price and order directly with no challenge buttons or discount offers.
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveProductAssign}
            className="px-4 py-2.5 rounded-md bg-[#141413] dark:bg-[#8C1D2F] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Product Tasks & Games Setting'}
          </button>

          {/* All Products Quick Tasks ON/OFF Matrix */}
          <div className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <h3 className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Catalog Tasks &amp; Games Status ({products.filter((p) => p.tasksEnabled).length} ON ·{' '}
                  {products.filter((p) => !p.tasksEnabled).length} OFF)
                </h3>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  Quickly enable or disable Tasks &amp; Games per product. Changes reflect immediately on storefront.
                </p>
              </div>
              <input
                type="text"
                value={productSearchFilter}
                onChange={(e) => setProductSearchFilter(e.target.value)}
                placeholder="Filter products..."
                className="px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs"
              />
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-[#E8E4DC] dark:divide-[#27272C] border border-[#E8E4DC] dark:border-[#27272C] rounded-lg">
              {products
                .filter((p) =>
                  !productSearchFilter.trim()
                    ? true
                    : p.name.toLowerCase().includes(productSearchFilter.trim().toLowerCase()) ||
                      p.categoryName.toLowerCase().includes(productSearchFilter.trim().toLowerCase())
                )
                .map((p) => {
                  const busy = quickToggleId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs bg-white dark:bg-[#16161A]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate text-[#141413] dark:text-[#F5F3EE]">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-[#6B6862] font-mono-tabular">
                          {p.parentSection} · Normal {formatINR(p.priceBreakdown.unitTotal)}
                          {p.tasksEnabled && p.taskCompletionPrice
                            ? ` · Challenge Unlock ${formatINR(p.taskCompletionPrice)}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAssignProdId(p.id)}
                          className="px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] text-[11px] hover:border-[#8C1D2F] cursor-pointer"
                        >
                          Edit Price
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickToggleProductTasks(p, !p.tasksEnabled)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                            p.tasksEnabled
                              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                              : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                          }`}
                        >
                          {busy ? 'Saving...' : p.tasksEnabled ? 'Tasks ON' : 'Tasks OFF'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      ) : subTab === 'reviews' ? (
        <div className="space-y-3">
          {submissions.length === 0 ? (
            <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
              No customer challenge submissions recorded yet.
            </div>
          ) : (
            submissions.map((sub) => (
              <div
                key={`${sub.targetType || 'product'}-${sub.id}`}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  {sub.proofImageUrl && (
                    <div className="w-16 h-16 rounded-md overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] shrink-0">
                      <SmartImage src={sub.proofImageUrl} alt="Proof" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{sub.taskTitle}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          sub.status === 'Approved'
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : sub.status === 'Rejected'
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <div className="text-[#6B6862]">
                      {sub.targetType === 'tailor_design' ? 'Stitch My Dress' : 'Product'}: <strong>{sub.productName}</strong> · Customer: {sub.customerName} ({sub.customerEmail})
                    </div>
                    {(sub.completionDurationSec != null || (sub.attemptsUsed ?? 0) > 0) && (
                      <div className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                        {sub.completionDurationSec != null ? `Duration: ${sub.completionDurationSec}s` : ''}
                        {sub.completionDurationSec != null && (sub.attemptsUsed ?? 0) > 0 ? ' · ' : ''}
                        {(sub.attemptsUsed ?? 0) > 0 ? `Wrong Attempts: ${sub.attemptsUsed}` : ''}
                      </div>
                    )}
                    {sub.submittedAnswer && (
                      <div className="text-[#4B4843] dark:text-[#C5C1B9]">Submitted: {sub.submittedAnswer}</div>
                    )}
                    {sub.aiVerificationNotes && (
                      <div className="text-[11px] text-[#6B6862] flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-[#8C1D2F]" />
                        <span>{sub.aiVerificationNotes}</span>
                      </div>
                    )}
                  </div>
                </div>

                {sub.status !== 'Approved' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleReviewSubmission(sub.id, 'Approved', sub.targetType)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#166534] text-white text-xs font-medium cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    {sub.status !== 'Rejected' && (
                      <button
                        type="button"
                        onClick={() => handleReviewSubmission(sub.id, 'Rejected', sub.targetType)}
                        className="px-3 py-1.5 rounded border border-[#DC2626] text-[#DC2626] text-xs font-medium cursor-pointer"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        /* Analytics & Abandonment Ledger */
        <div className="space-y-4">
          {analytics && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
                <div className="text-[11px] text-[#6B6862]">Total Product Sessions</div>
                <div className="font-mono-tabular text-xl font-semibold mt-1">{analytics.summary.totalSessions}</div>
              </div>
              <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
                <div className="text-[11px] text-[#6B6862]">Full 6/6 Unlocks</div>
                <div className="font-mono-tabular text-xl font-semibold mt-1 text-[#166534] dark:text-[#6EE7B7]">
                  {analytics.summary.unlockedSessions} ({analytics.summary.unlockRate}%)
                </div>
              </div>
              <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
                <div className="text-[11px] text-[#6B6862]">Challenges Started</div>
                <div className="font-mono-tabular text-xl font-semibold mt-1">{analytics.summary.totalInstances}</div>
              </div>
              <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
                <div className="text-[11px] text-[#6B6862]">Challenges Completed</div>
                <div className="font-mono-tabular text-xl font-semibold mt-1">{analytics.summary.completedInstances}</div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-wider text-[#6B6862] bg-[#FAF9F7] dark:bg-[#121216]">
                  <th className="py-3 px-4 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-[#8C1D2F]" />
                      Challenge
                    </span>
                  </th>
                  <th className="py-3 px-4 font-semibold">Type & Tier</th>
                  <th className="py-3 px-4 font-semibold text-right">Started</th>
                  <th className="py-3 px-4 font-semibold text-right">Completed</th>
                  <th className="py-3 px-4 font-semibold text-right">Abandoned</th>
                  <th className="py-3 px-4 font-semibold text-right">Abandonment %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {(analytics?.games || []).map((g) => (
                  <tr key={g.taskId}>
                    <td className="py-3 px-4 font-medium text-[#141413] dark:text-[#F5F3EE]">{g.title}</td>
                    <td className="py-3 px-4 text-[#6B6862] font-mono-tabular">
                      {g.coreType.replace(/_/g, ' ')} · {g.difficulty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{g.startedCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#166534] dark:text-[#6EE7B7]">
                      {g.completedCount} ({g.completionRate}%)
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{g.abandonedCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {g.abandonmentRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
