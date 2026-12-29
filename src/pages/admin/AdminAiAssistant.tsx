import React, { useCallback, useEffect, useRef, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Eye,
  ImagePlus,
  Loader2,
  RotateCw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest, BACKEND_CONNECTED, BACKEND_DISCONNECTED_MESSAGE } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { AiAdminSessionState, Product, ProductViewMedia, TaskGameRecord } from '../../shared/types';

interface Props {
  token: string;
  onProductPublished: () => Promise<void> | void;
}

export function AdminAiAssistant({ token, onProductPublished }: Props) {
  const [session, setSession] = useState<AiAdminSessionState | null>(null);
  const [tasksList, setTasksList] = useState<TaskGameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadingImgs, setUploadingImgs] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [inputText, setInputText] = useState('');
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [activeViewSlot, setActiveViewSlot] = useState<string>('front');
  const [spinDegree, setSpinDegree] = useState<number>(0);
  const [streamingReply, setStreamingReply] = useState<string>('');
  const [pendingUserMsg, setPendingUserMsg] = useState<{ content: string; imageUrls: string[] } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sendingLockRef = useRef<boolean>(false);

  const loadSession = useCallback(async () => {
    try {
      const sessRes = await apiRequest<{ session: AiAdminSessionState }>('/api/admin/ai/session', { token });
      setSession(sessRes.session);
      setTasksList([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load AI session.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: streamingReply ? 'auto' : 'smooth' });
  }, [session?.messages?.length, sending, streamingReply]);

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (files.length === 0) return;
    setUploadingImgs(true);
    setErrorMsg(null);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const res = await uploadMediaFile({
          file,
          token,
          endpoint: '/api/admin/upload-image',
          purpose: 'admin_media',
          allowedKind: 'image_or_video',
          onProgress: (state) => setUploadState(state),
        });
        uploadedUrls.push(res.url);
      }
      setAttachedImages((prev) => Array.from(new Set([...prev, ...uploadedUrls])));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploadingImgs(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCancelStream = () => {
    if (!sending) return;
    abortRef.current?.abort();
  };

  const handleSend = async (customText?: string) => {
    const msg = (customText ?? inputText).trim();
    const imagesToSend = [...attachedImages];
    if ((!msg && imagesToSend.length === 0) || sending || sendingLockRef.current) return;

    sendingLockRef.current = true;
    setSending(true);
    setErrorMsg(null);
    setStatusBanner(null);
    setStreamingReply('');
    setPendingUserMsg({
      content: msg || 'Uploaded garment images',
      imageUrls: imagesToSend,
    });
    if (!customText) setInputText('');
    setAttachedImages([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      if (!BACKEND_CONNECTED) {
        throw new Error(BACKEND_DISCONNECTED_MESSAGE);
      }
      const res = await fetch('/api/admin/ai/chat-stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: msg, imageUrls: imagesToSend }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `AI request failed with status ${res.status}.`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamCompleted = false;

      const processEventBlock = (block: string) => {
        const lines = block.split(/\r?\n/);
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;
        const rawData = dataLines.join('\n');
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(rawData) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'delta' && typeof parsed.text === 'string') {
          setStreamingReply((prev) => prev + parsed.text);
        } else if (eventName === 'reset') {
          setStreamingReply('');
        } else if (eventName === 'done' && parsed.session) {
          streamCompleted = true;
          setSession(parsed.session as AiAdminSessionState);
          setPendingUserMsg(null);
          setStreamingReply('');
        } else if (eventName === 'error') {
          throw new Error(String(parsed.error || 'Gemini AI request failed.'));
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';
        for (const part of parts) {
          if (part.trim()) processEventBlock(part);
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (!streamCompleted && !controller.signal.aborted) {
        await loadSession();
      }
    } catch (err) {
      setPendingUserMsg(null);
      setStreamingReply('');
      if (controller.signal.aborted) {
        setStatusBanner('Generation stopped. Your message is preserved below so you can edit or resend.');
        if (!customText && msg) setInputText((prev) => prev || msg);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'AI assistant network error. Please try again.');
        if (!customText && msg) setInputText((prev) => prev || msg);
      }
      // Refresh session quietly in case images were persisted to draft before failure
      loadSession().catch(() => undefined);
    } finally {
      abortRef.current = null;
      sendingLockRef.current = false;
      setSending(false);
    }
  };

  const handleClearChat = async () => {
    if (sending) {
      abortRef.current?.abort();
    }
    setErrorMsg(null);
    setStatusBanner(null);
    setPendingUserMsg(null);
    setStreamingReply('');
    try {
      const res = await apiRequest<{ session: AiAdminSessionState }>('/api/admin/ai/session', {
        method: 'DELETE',
        token,
      });
      setSession(res.session);
      setAttachedImages([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not clear session.');
    }
  };

  const syncDraftPatch = async (patch: Record<string, unknown>, regenerateViews = false) => {
    try {
      const res = await apiRequest<{ session: AiAdminSessionState }>('/api/admin/ai/draft', {
        method: 'POST',
        token,
        body: { draftUpdates: patch, regenerateViews },
      });
      setSession(res.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Draft update failed.');
    }
  };

  const handleConfirmOrderAction = async (confirm: boolean) => {
    setConfirmingOrder(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ session: AiAdminSessionState }>('/api/admin/ai/confirm-action', {
        method: 'POST',
        token,
        body: { confirm },
      });
      setSession(res.session);
      setStatusBanner(confirm ? 'Order status update authorized and saved.' : 'Pending order action cancelled.');
      await onProductPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to execute order update.');
    } finally {
      setConfirmingOrder(false);
    }
  };

  const handlePublishDraft = async () => {
    if (!session || publishing) return;
    if (session.draft.tasksEnabled) {
      const normal = Number(session.draft.normalPrice || 0);
      const special = Number(session.draft.taskCompletionPrice || 0);
      if (!Number.isFinite(special) || special <= 0) {
        setErrorMsg('Enter a valid Special Task Price (> ₹0) when Tasks & Games are enabled.');
        return;
      }
      if (normal > 0 && special >= normal) {
        setErrorMsg('Special Task Price must be lower than Normal Price.');
        return;
      }
    }
    setPublishing(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const res = await apiRequest<{ product: Product; session: AiAdminSessionState }>('/api/admin/ai/publish-draft', {
        method: 'POST',
        token,
        body: { draft: session.draft },
      });
      setSession(res.session);
      setShowPublishConfirm(false);
      setStatusBanner(`Published "${res.product.name}" to the storefront catalog.`);
      await onProductPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not publish draft.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading || !session) {
    return (
      <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex items-center justify-center gap-3 text-sm text-[#6B6862]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading ZENZE AI Admin Assistant...</span>
      </div>
    );
  }

  const { draft, smartPricing, completionPercent, missingFields, pendingOrderAction, messages } = session;
  const views: ProductViewMedia[] = draft.generatedViews || [];
  const activeView = views.find((v) => v.slot === activeViewSlot) || views[0] || null;
  const activeTurntableShowBack = spinDegree > 90 && spinDegree < 270;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEFT: AI Conversation Workspace */}
      <div className="xl:col-span-7 flex flex-col rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden min-h-[620px] max-h-[780px]">
        {/* Chat Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F7] dark:bg-[#121216]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#141413] dark:bg-[#8C1D2F] text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold leading-tight">ZENZE AI Admin Assistant</h2>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Conversational onboarding · Smart pricing · Order queries
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#E8E4DC] dark:border-[#27272C] rounded-md hover:border-[#8C1D2F] text-[#6B6862] hover:text-[#8C1D2F] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Chat</span>
          </button>
        </div>

        {/* Alerts */}
        {uploadState && (
          <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
        )}
        {errorMsg && (
          <div className="mx-4 mt-3 p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs flex items-start justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {statusBanner && (
          <div className="mx-4 mt-3 p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center justify-between gap-2">
            <span>{statusBanner}</span>
            <button type="button" onClick={() => setStatusBanner(null)} className="shrink-0 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Command Starters */}
        <div className="px-4 py-2.5 border-b border-[#E8E4DC]/70 dark:border-[#27272C]/70 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            "Upload a men's casual shirt",
            "Upload a women's ready-made dress",
            'Create 5 new medium word intelligence challenges',
            'Show me which games customers are abandoning',
            'Show me recent orders',
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => handleSend(prompt)}
              disabled={sending}
              className="px-2.5 py-1 text-[11px] font-medium whitespace-nowrap rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1D1D22] hover:border-[#8C1D2F] cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Chat Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                  m.role === 'user'
                    ? 'bg-[#141413] text-white dark:bg-[#8C1D2F]'
                    : 'bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2B2B32] text-[#141413] dark:text-[#F5F3EE]'
                }`}
              >
                {m.imageUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {m.imageUrls.map((url, idx) => (
                      <div key={idx} className="w-16 h-20 rounded-md overflow-hidden border border-white/20">
                        <SmartImage src={url} alt="Uploaded dress photo" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
                <p className="whitespace-pre-wrap text-[13px]">{m.content}</p>
              </div>
            </div>
          ))}

          {pendingUserMsg && (
            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-2 bg-[#141413] text-white dark:bg-[#8C1D2F]">
                {pendingUserMsg.imageUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pendingUserMsg.imageUrls.map((url, idx) => (
                      <div key={idx} className="w-16 h-20 rounded-md overflow-hidden border border-white/20">
                        <SmartImage src={url} alt="Uploaded dress photo" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
                <p className="whitespace-pre-wrap text-[13px]">{pendingUserMsg.content}</p>
              </div>
            </div>
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="max-w-[88%] px-4 py-3 rounded-xl bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2B2B32] text-[#141413] dark:text-[#F5F3EE] space-y-2">
                {streamingReply ? (
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed">
                    {streamingReply}
                    <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#8C1D2F] animate-pulse" />
                  </p>
                ) : (
                  <div className="text-xs text-[#6B6862] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C1D2F]" />
                    <span>ZENZE AI is thinking...</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mandatory Admin Authorization Card for AI-Proposed Order Status Updates */}
          {pendingOrderAction && (
            <div className="p-4 rounded-xl border-2 border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#8C1D2F] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-sm text-[#8C1D2F] dark:text-[#FCA5A5]">
                    Admin Confirmation Required — Order {pendingOrderAction.orderNumber}
                  </div>
                  <p className="text-[#4B4843] dark:text-[#D5D1C8]">
                    Customer: <strong>{pendingOrderAction.customerName}</strong> · Reason: {pendingOrderAction.reason}
                  </p>
                  <div className="flex flex-wrap gap-4 pt-1 font-mono-tabular">
                    {pendingOrderAction.proposedOrderStatus && (
                      <span>
                        Order Status: <strong>{pendingOrderAction.currentOrderStatus}</strong> →{' '}
                        <strong className="text-[#8C1D2F] dark:text-[#FCA5A5]">
                          {pendingOrderAction.proposedOrderStatus}
                        </strong>
                      </span>
                    )}
                    {pendingOrderAction.proposedPaymentStatus && (
                      <span>
                        Payment: <strong>{pendingOrderAction.currentPaymentStatus}</strong> →{' '}
                        <strong className="text-[#8C1D2F] dark:text-[#FCA5A5]">
                          {pendingOrderAction.proposedPaymentStatus}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={confirmingOrder}
                  onClick={() => handleConfirmOrderAction(true)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer disabled:opacity-50"
                >
                  {confirmingOrder ? 'Saving...' : 'Confirm Update'}
                </button>
                <button
                  type="button"
                  disabled={confirmingOrder}
                  onClick={() => handleConfirmOrderAction(false)}
                  className="px-3.5 py-2 text-xs border border-[#E8E4DC] dark:border-[#3A3A44] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Pending Attached Image Previews + Composer */}
        <div className="p-3 sm:p-4 border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-2.5">
          {attachedImages.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {attachedImages.map((url, idx) => (
                <div key={url} className="relative w-14 h-16 rounded-md overflow-hidden border border-[#8C1D2F]">
                  <SmartImage src={url} alt={`Attachment ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove attachment"
                    onClick={() => setAttachedImages((prev) => prev.filter((u) => u !== url))}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_MEDIA_ACCEPT}
              multiple
              onChange={handleImageSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingImgs || sending}
              title="Upload Front / Back Product Pictures"
              className="h-11 px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
            >
              {uploadingImgs ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Photos</span>
            </button>

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Reply naturally or give a command (e.g., 'Wholesale ₹150, delivery ₹50, normal price ₹499')..."
              className="flex-1 resize-none px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] focus:outline-none focus:border-[#8C1D2F]"
            />

            {sending ? (
              <button
                type="button"
                onClick={handleCancelStream}
                className="h-11 px-4 rounded-lg bg-[#8C1D2F] text-white hover:opacity-90 flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!inputText.trim() && attachedImages.length === 0}
                className="h-11 px-4 rounded-lg bg-[#141413] dark:bg-[#8C1D2F] text-white hover:bg-[#8C1D2F] flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-40 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT: Progress, Smart Pricing, Studio 6-View & Final Publish Preview */}
      <div className="xl:col-span-5 space-y-4">
        {/* Progress Indicator */}
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
              Product Onboarding Progress
            </span>
            <span className="text-xs font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#FCA5A5]">
              {completionPercent}% Ready
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#EFECE6] dark:bg-[#23232A] overflow-hidden">
            <div
              className="h-full bg-[#8C1D2F] transition-all duration-300"
              style={{ width: `${completionPercent}%` }}
            />
          </div>
          {missingFields.length > 0 && (
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Still needed: {missingFields.join(' · ')}
            </p>
          )}
        </div>

        {/* Studio Multi-Angle & 360° Preview */}
        {views.length > 0 && (
          <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#8C1D2F]" />
                <h3 className="text-sm font-semibold">Studio Presentation Views</h3>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#222229] border border-[#E8E4DC] dark:border-[#32323B] text-[#6B6862]">
                Derived from uploaded photos
              </span>
            </div>

            {activeView && (
              <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C]">
                <img
                  src={
                    activeView.slot === 'turntable'
                      ? activeTurntableShowBack
                        ? draft.backImageUrl || draft.frontImageUrl
                        : draft.frontImageUrl || draft.backImageUrl
                      : activeView.imageUrl
                  }
                  alt={activeView.label}
                  className="w-full h-full object-cover transition-transform duration-300"
                  style={{
                    transform: `scale(${activeView.zoomScale || 1}) rotateY(${
                      activeView.slot === 'turntable' ? `${Math.sin((spinDegree * Math.PI) / 180) * 14}deg` : '0deg'
                    })`,
                    objectPosition: activeView.objectPosition || '50% 35%',
                  }}
                />
                <div className="absolute bottom-2 left-2 right-2 px-2.5 py-1.5 rounded bg-black/70 text-white text-[11px] flex items-center justify-between gap-2">
                  <span>{activeView.label}</span>
                  <span className="text-[10px] opacity-80">Source photography</span>
                </div>
              </div>
            )}

            {activeView?.slot === 'turntable' && (
              <div className="flex items-center gap-2 text-[11px] text-[#6B6862]">
                <RotateCw className="w-3.5 h-3.5" />
                <span>360° Scrub:</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={spinDegree}
                  onChange={(e) => setSpinDegree(Number(e.target.value))}
                  className="flex-1 accent-[#8C1D2F]"
                />
                <span className="font-mono-tabular w-9 text-right">{spinDegree}°</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              {views.map((v) => (
                <button
                  key={v.slot}
                  type="button"
                  onClick={() => setActiveViewSlot(v.slot)}
                  className={`px-2 py-1.5 rounded text-[11px] font-medium border cursor-pointer truncate ${
                    activeView?.slot === v.slot
                      ? 'border-[#8C1D2F] bg-[#8C1D2F] text-white'
                      : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                  }`}
                >
                  {v.label.replace(' Studio', '').replace(' Presentation', '')}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Smart Pricing Calculator */}
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Smart Pricing Calculator</h3>
            <span className="text-[11px] font-mono-tabular text-[#6B6862]">
              Total Internal Cost + Allocation: {formatINR(smartPricing.totalInternalCost + Number(draft.companyProfit ?? smartPricing.companyProfit ?? 50))}
            </span>
          </div>

          {(() => {
            const directCost = smartPricing.totalInternalCost;
            const allocation = Number(draft.companyProfit ?? smartPricing.companyProfit ?? 50);
            const normalPriceVal = Number(draft.normalPrice ?? smartPricing.calculatedTargetPrice ?? 499);
            const tasksOn = Boolean(draft.tasksEnabled);
            const taskPriceVal = Number(draft.taskCompletionPrice ?? 0);
            const normalBalance = Math.round((normalPriceVal - directCost) * 100) / 100;
            const taskBalance = Math.round((taskPriceVal - directCost) * 100) / 100;
            return (
              <>
                <div className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1E1E24] space-y-2 text-xs">
                  <div className="font-semibold">Apply ZENZE Unlock?</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        syncDraftPatch({
                          tasksEnabled: false,
                          taskCompletionPrice: null,
                          attachTaskIds: [],
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border text-left flex items-center gap-1.5 cursor-pointer text-[11px] ${
                        !tasksOn
                          ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                          : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                      }`}
                    >
                      <input type="radio" readOnly checked={!tasksOn} className="accent-[#141413]" />
                      <span>NO – Disable ZENZE Unlock</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        syncDraftPatch({
                          tasksEnabled: true,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border text-left flex items-center gap-1.5 cursor-pointer text-[11px] ${
                        tasksOn
                          ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                          : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                      }`}
                    >
                      <input type="radio" readOnly checked={tasksOn} className="accent-[#8C1D2F]" />
                      <span>YES – Enable ZENZE Unlock</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
                    <div className="text-[10px] text-[#6B6862]">Direct Cost (W+P+D+O)</div>
                    <div className="font-mono-tabular font-semibold">{formatINR(directCost)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
                    <div className="text-[10px] text-[#6B6862]">Company Allocation (Separate)</div>
                    <div className="font-mono-tabular font-semibold">{formatINR(allocation)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
                    <div className="text-[10px] text-[#6B6862]">Normal Balance (Est.)</div>
                    <div className={`font-mono-tabular font-semibold ${normalBalance >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                      {formatINR(normalBalance)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24]">
                    <div className="text-[10px] text-[#6B6862]">Task Balance (Est.)</div>
                    {tasksOn ? (
                      <div className={`font-mono-tabular font-semibold ${taskBalance >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                        {formatINR(taskBalance)}
                      </div>
                    ) : (
                      <div className="font-mono-tabular text-[#6B6862]">Disabled</div>
                    )}
                  </div>
                  <div className={tasksOn ? '' : 'col-span-2'}>
                    <label className="block text-[10px] text-[#6B6862] mb-1">Normal Price (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.normalPrice ?? ''}
                      onChange={(e) =>
                        syncDraftPatch({
                          normalPrice: e.target.value ? Number(e.target.value) : null,
                          pricingMismatchConfirmed: false,
                        })
                      }
                      placeholder="e.g. 499"
                      className="w-full px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs font-mono-tabular"
                    />
                  </div>
                  {tasksOn && (
                    <div>
                      <label className="block text-[10px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-1">
                        Special Price (₹) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={draft.taskCompletionPrice ?? ''}
                        onChange={(e) =>
                          syncDraftPatch({
                            taskCompletionPrice: e.target.value ? Number(e.target.value) : null,
                            pricingMismatchConfirmed: false,
                          })
                        }
                        placeholder="e.g. 350"
                        className="w-full px-2.5 py-1.5 rounded border border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-xs font-mono-tabular"
                      />
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                  Estimated balances before other applicable expenses and taxes (not guaranteed net profit).
                </p>
              </>
            );
          })()}

          {smartPricing.warnings.length > 0 && (
            <div className="p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#3A2D12] text-[#92400E] dark:text-[#FCD34D] text-[11px] space-y-2">
              <div className="flex items-start gap-1.5 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Pricing Discrepancy Detected</span>
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {smartPricing.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <label className="flex items-center gap-2 pt-1 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.pricingMismatchConfirmed}
                  onChange={(e) => syncDraftPatch({ pricingMismatchConfirmed: e.target.checked })}
                  className="accent-[#8C1D2F]"
                />
                <span>I confirm these custom prices intentionally differ from target cost + profit.</span>
              </label>
            </div>
          )}
        </div>

        {/* Final Product Summary & Task Attachment + Publish */}
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8C1D2F]" />
              <h3 className="text-sm font-semibold">Final Product Preview</h3>
            </div>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C]">
              {draft.department === 'Mens' ? 'Boys / Men' : 'Girls / Women'}
            </span>
          </div>

          <div className="text-xs space-y-1.5 text-[#4B4843] dark:text-[#C5C1B9]">
            <div>
              <span className="text-[#6B6862]">Title:</span>{' '}
              <strong className="text-[#141413] dark:text-[#F5F3EE]">{draft.name || 'Not set yet'}</strong>
            </div>
            <div>
              <span className="text-[#6B6862]">Type / Fabric:</span>{' '}
              {draft.dressType || '—'} · {draft.fabricName || '—'} ·{' '}
              {draft.productType === 'custom_stitching' ? 'Custom Stitching' : 'Ready Made'}
            </div>
            <div>
              <span className="text-[#6B6862]">Supplier:</span> {draft.supplierName || '—'}
            </div>
            <div>
              <span className="text-[#6B6862]">Sizes:</span> {draft.availableSizes.join(', ') || '—'} ·{' '}
              <span className="text-[#6B6862]">Stock:</span> {draft.stockPerSize ?? 10}/size
            </div>
            {draft.seoTitle && (
              <div className="text-[11px] text-[#6B6862] truncate">SEO: {draft.seoTitle}</div>
            )}
          </div>

          {draft.tasksEnabled && tasksList.length > 0 && (
            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
              <div className="text-[11px] font-medium text-[#6B6862]">
                Attach Tasks & Games for Special Price Unlock:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tasksList
                  .filter((t) => t.isActive)
                  .slice(0, 8)
                  .map((t) => {
                    const checked = draft.attachTaskIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          const next = checked
                            ? draft.attachTaskIds.filter((id) => id !== t.id)
                            : [...draft.attachTaskIds, t.id];
                          syncDraftPatch({ attachTaskIds: next });
                        }}
                        className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                          checked
                            ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#8C1D2F] dark:border-[#8C1D2F]'
                            : 'border-[#E8E4DC] dark:border-[#27272C]'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {t.title}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {showPublishConfirm ? (
            <div className="p-3.5 rounded-lg border-2 border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] space-y-2.5">
              <div className="text-xs font-semibold text-[#8C1D2F] dark:text-[#FCA5A5]">
                Confirm Live Storefront Publish
              </div>
              <p className="text-[11px] text-[#4B4843] dark:text-[#D5D1C8]">
                Publish <strong>{draft.name}</strong> to{' '}
                <strong>{draft.department === 'Mens' ? 'Boys / Men' : 'Girls / Women'}</strong> at{' '}
                <strong>{formatINR(draft.normalPrice || 0)}</strong>
                {draft.tasksEnabled && draft.taskCompletionPrice
                  ? ` (Special Price: ${formatINR(draft.taskCompletionPrice)})`
                  : ' (ZENZE Unlock: NO)'}
                ?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublishDraft}
                  className="flex-1 py-2 px-3 rounded-md bg-[#8C1D2F] text-white font-medium text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{publishing ? 'Publishing...' : 'Confirm Publish'}</span>
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => setShowPublishConfirm(false)}
                  className="py-2 px-3 rounded-md border border-[#E8E4DC] dark:border-[#3A3A44] text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={
                publishing ||
                !draft.name.trim() ||
                !draft.normalPrice ||
                ((smartPricing.hasMismatch || smartPricing.hasLossRisk) && !draft.pricingMismatchConfirmed)
              }
              onClick={() => setShowPublishConfirm(true)}
              className="w-full py-3 px-4 rounded-lg bg-[#8C1D2F] text-white font-medium text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-95 cursor-pointer disabled:opacity-40"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve & Publish Product</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
