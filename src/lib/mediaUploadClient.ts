import { isSupabaseConfigured } from '../config/supabaseConfig';
import { BACKEND_CONNECTED, BACKEND_DISCONNECTED_MESSAGE } from './api';
import { uploadCatalogMediaToSupabase } from './supabaseCatalog';
import {
  MULTIPART_THRESHOLD_BYTES,
  UPLOAD_CHUNK_SIZE_BYTES,
  validateUploadFileClient,
  type DetectedMediaType,
  type MultipartUploadPurpose,
  type UploadMediaKind,
} from '../shared/mediaUpload';

export interface UploadProgressState {
  fileName: string;
  fileSize: number;
  loadedBytes: number;
  percent: number;
  phase: 'selected' | 'uploading' | 'processing' | 'completed' | 'error';
  currentChunk?: number;
  totalChunks?: number;
  error?: string;
}

export interface UploadedMediaResult<T = Record<string, unknown>> {
  url: string;
  originalName: string;
  mimeType: string;
  mediaType: DetectedMediaType;
  fileSize: number;
  raw: T;
}

export interface UploadMediaOptions {
  file: File;
  token: string;
  /** Direct streaming endpoint for files <= 8 MB (e.g. /api/admin/upload-image) */
  endpoint: string;
  /** Multipart upload purpose for resumable chunked uploads > 8 MB */
  purpose: MultipartUploadPurpose;
  /** Allowed file kinds */
  allowedKind?: UploadMediaKind;
  /** Optional override filename sent in header/metadata */
  fileNameOverride?: string;
  /** Optional extra headers for direct upload (e.g. X-Video-Title, X-Publish-State) */
  extraHeaders?: Record<string, string>;
  /** Optional metadata saved in multipart session (e.g. { title, publishNow }) */
  metadata?: Record<string, unknown>;
  /** Live progress callback */
  onProgress?: (state: UploadProgressState) => void;
  /** Optional AbortSignal for cancellation */
  signal?: AbortSignal;
  /** Resume a previously started multipart upload session after failure */
  existingUploadId?: string;
  /** Notified when a multipart upload session is created so UI can resume on retry */
  onSessionCreated?: (uploadId: string) => void;
}

const MAX_CHUNK_RETRIES = 5;

function sendXhrBinary<T>(params: {
  method: 'POST' | 'PUT';
  url: string;
  body: Blob;
  token: string;
  contentType: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<T> {
  if (!BACKEND_CONNECTED) {
    return Promise.reject(new Error(BACKEND_DISCONNECTED_MESSAGE));
  }
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(params.method, params.url, true);
    xhr.timeout = 0; // Do not prematurely kill slow 1 GB chunk uploads
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'fetch');
    if (params.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }
    xhr.setRequestHeader('Content-Type', params.contentType || 'application/octet-stream');
    if (params.headers) {
      for (const [key, value] of Object.entries(params.headers)) {
        xhr.setRequestHeader(key, value);
      }
    }

    const onAbort = () => {
      xhr.abort();
    };
    if (params.signal) {
      if (params.signal.aborted) {
        reject(new Error('Upload cancelled.'));
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      if (params.signal) {
        params.signal.removeEventListener('abort', onAbort);
      }
    };

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0 && params.onProgress) {
        params.onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      cleanup();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T);
      } else {
        const msg =
          typeof parsed.error === 'string' && parsed.error.trim()
            ? parsed.error
            : `Upload failed with status ${xhr.status}.`;
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network error during file upload.'));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new Error('Upload cancelled.'));
    };

    xhr.send(params.body);
  });
}

async function jsonPost<T>(url: string, token: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  if (!BACKEND_CONNECTED) {
    throw new Error(BACKEND_DISCONNECTED_MESSAGE);
  }
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let parsed: Record<string, unknown> = {};
  try {
    parsed = (await res.json()) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Request failed with status ${res.status}.`;
    throw new Error(msg);
  }
  return parsed as T;
}

/**
 * Uploads an image or video file up to 1 GB without converting to base64 or
 * reducing quality:
 * - Files <= 8 MB stream directly as raw binary with XHR progress.
 * - Files > 8 MB automatically use resumable 8 MB chunked multipart uploads with
 *   per-chunk retry, accurate aggregate progress, and resumable retry after failure.
 */
export async function uploadMediaFile<T extends Record<string, unknown> = Record<string, unknown>>(
  options: UploadMediaOptions
): Promise<UploadedMediaResult<T>> {
  const {
    file,
    token,
    endpoint,
    purpose,
    allowedKind = 'image_or_video',
    fileNameOverride,
    extraHeaders,
    metadata,
    onProgress,
    signal,
    existingUploadId,
    onSessionCreated,
  } = options;

  const displayName = fileNameOverride || file.name;
  const validation = validateUploadFileClient(
    { name: file.name, type: file.type, size: file.size },
    allowedKind
  );
  if (!validation.ok) {
    onProgress?.({
      fileName: displayName,
      fileSize: file.size,
      loadedBytes: 0,
      percent: 0,
      phase: 'error',
      error: validation.error,
    });
    throw new Error(validation.error);
  }

  // Emit initial selected/uploading state with exact filename & size
  onProgress?.({
    fileName: displayName,
    fileSize: file.size,
    loadedBytes: 0,
    percent: 0,
    phase: 'uploading',
  });

  // Route directly to Supabase Storage (product-media bucket) when Supabase is configured.
  if (isSupabaseConfigured()) {
    try {
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      onProgress?.({
        fileName: displayName,
        fileSize: file.size,
        loadedBytes: Math.round(file.size * 0.25),
        percent: 25,
        phase: 'uploading',
      });
      const folder = String(purpose || 'admin-media').replace(/_/g, '-');
      const uploaded = await uploadCatalogMediaToSupabase(file, folder);
      onProgress?.({
        fileName: displayName,
        fileSize: file.size,
        loadedBytes: file.size,
        percent: 100,
        phase: 'completed',
      });
      return {
        url: uploaded.url,
        originalName: displayName,
        mimeType: file.type || validation.mimeType,
        mediaType: validation.mediaType,
        fileSize: file.size,
        raw: { url: uploaded.url, path: uploaded.path } as unknown as T,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supabase Storage upload failed.';
      onProgress?.({
        fileName: displayName,
        fileSize: file.size,
        loadedBytes: 0,
        percent: 0,
        phase: 'error',
        error: msg,
      });
      throw err;
    }
  }

  // Small/medium files: single direct binary stream (zero base64 overhead)
  if (file.size <= MULTIPART_THRESHOLD_BYTES) {
    try {
      const response = await sendXhrBinary<T>({
        method: 'POST',
        url: endpoint,
        body: file,
        token,
        contentType: file.type || validation.mimeType,
        headers: {
          'X-File-Name': encodeURIComponent(displayName),
          ...(extraHeaders || {}),
        },
        signal,
        onProgress: (loaded, total) => {
          const pct = Math.min(99, Math.round((loaded / total) * 100));
          onProgress?.({
            fileName: displayName,
            fileSize: file.size,
            loadedBytes: loaded,
            percent: pct,
            phase: loaded >= total ? 'processing' : 'uploading',
          });
        },
      });

      onProgress?.({
        fileName: displayName,
        fileSize: file.size,
        loadedBytes: file.size,
        percent: 100,
        phase: 'completed',
      });

      return {
        url: typeof response.url === 'string' ? response.url : '',
        originalName: typeof response.originalName === 'string' ? response.originalName : displayName,
        mimeType: typeof response.mimeType === 'string' ? response.mimeType : validation.mimeType,
        mediaType:
          response.mediaType === 'video' || response.mediaType === 'image'
            ? response.mediaType
            : validation.mediaType,
        fileSize: typeof response.fileSize === 'number' ? response.fileSize : file.size,
        raw: response,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      onProgress?.({
        fileName: displayName,
        fileSize: file.size,
        loadedBytes: 0,
        percent: 0,
        phase: 'error',
        error: msg,
      });
      throw err;
    }
  }

  // Large files (> 8 MB up to 1 GB): resumable chunked multipart upload
  let uploadId = existingUploadId || '';
  let lastLoadedBytes = 0;
  try {
    let chunkSize = UPLOAD_CHUNK_SIZE_BYTES;
    let totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
    let alreadyUploaded = new Set<number>();

    // Resume an existing server-side multipart session when retrying
    if (uploadId && BACKEND_CONNECTED) {
      try {
        const statusRes = await fetch(
          `/api/uploads/multipart/${encodeURIComponent(uploadId)}/status`,
          {
            method: 'GET',
            credentials: 'include',
            signal,
            headers: {
              'X-Requested-With': 'fetch',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          }
        );
        if (statusRes.ok) {
          const statusJson = (await statusRes.json()) as {
            chunkSize?: number;
            totalChunks?: number;
            uploadedChunks?: number[];
          };
          chunkSize = statusJson.chunkSize || UPLOAD_CHUNK_SIZE_BYTES;
          totalChunks = statusJson.totalChunks || Math.max(1, Math.ceil(file.size / chunkSize));
          alreadyUploaded = new Set<number>(statusJson.uploadedChunks || []);
        } else {
          uploadId = '';
        }
      } catch {
        uploadId = '';
      }
    }

    if (!uploadId) {
      const initRes = await jsonPost<{
        uploadId: string;
        chunkSize: number;
        totalChunks: number;
        uploadedChunks: number[];
      }>(
        '/api/uploads/multipart/init',
        token,
        {
          purpose,
          fileName: displayName,
          contentType: file.type || validation.mimeType,
          fileSize: file.size,
          metadata: metadata || {},
        },
        signal
      );

      uploadId = initRes.uploadId;
      chunkSize = initRes.chunkSize || UPLOAD_CHUNK_SIZE_BYTES;
      totalChunks = initRes.totalChunks || Math.max(1, Math.ceil(file.size / chunkSize));
      alreadyUploaded = new Set<number>(initRes.uploadedChunks || []);
      onSessionCreated?.(uploadId);
    }

    let completedBytes = 0;

    for (let idx = 0; idx < totalChunks; idx++) {
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      const start = idx * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      const blob = file.slice(start, end);

      if (alreadyUploaded.has(idx)) {
        completedBytes += blob.size;
        lastLoadedBytes = completedBytes;
        const pct = Math.min(99, Math.round((completedBytes / file.size) * 100));
        onProgress?.({
          fileName: displayName,
          fileSize: file.size,
          loadedBytes: completedBytes,
          percent: pct,
          phase: 'uploading',
          currentChunk: idx + 1,
          totalChunks,
        });
        continue;
      }

      let lastErr: Error | null = null;
      for (let attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
        try {
          await sendXhrBinary({
            method: 'PUT',
            url: `/api/uploads/multipart/${encodeURIComponent(uploadId)}/chunk?index=${idx}`,
            body: blob,
            token,
            contentType: 'application/octet-stream',
            signal,
            onProgress: (chunkLoaded) => {
              const aggregate = Math.min(file.size, completedBytes + chunkLoaded);
              lastLoadedBytes = aggregate;
              const pct = Math.min(99, Math.round((aggregate / file.size) * 100));
              onProgress?.({
                fileName: displayName,
                fileSize: file.size,
                loadedBytes: aggregate,
                percent: pct,
                phase: 'uploading',
                currentChunk: idx + 1,
                totalChunks,
              });
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Chunk upload failed.');
          // Never retry validation/4xx fatal errors or user cancellation
          const fatal =
            signal?.aborted ||
            /cancelled|maximum file size|invalid|not have a valid|expired|permission|unsupported/i.test(
              lastErr.message
            );
          if (fatal || attempt === MAX_CHUNK_RETRIES) {
            throw lastErr;
          }
          const backoffMs = Math.min(10000, 750 * Math.pow(2, attempt - 1)) + Math.floor(Math.random() * 300);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }
      if (lastErr) throw lastErr;
      completedBytes += blob.size;
      lastLoadedBytes = completedBytes;
    }

    onProgress?.({
      fileName: displayName,
      fileSize: file.size,
      loadedBytes: file.size,
      percent: 99,
      phase: 'processing',
      currentChunk: totalChunks,
      totalChunks,
    });

    const completeRes = await jsonPost<T>(
      `/api/uploads/multipart/${encodeURIComponent(uploadId)}/complete`,
      token,
      {},
      signal
    );

    onProgress?.({
      fileName: displayName,
      fileSize: file.size,
      loadedBytes: file.size,
      percent: 100,
      phase: 'completed',
      currentChunk: totalChunks,
      totalChunks,
    });

    return {
      url: typeof completeRes.url === 'string' ? completeRes.url : '',
      originalName:
        typeof completeRes.originalName === 'string' ? completeRes.originalName : displayName,
      mimeType:
        typeof completeRes.mimeType === 'string' ? completeRes.mimeType : validation.mimeType,
      mediaType:
        completeRes.mediaType === 'video' || completeRes.mediaType === 'image'
          ? completeRes.mediaType
          : validation.mediaType,
      fileSize: typeof completeRes.fileSize === 'number' ? completeRes.fileSize : file.size,
      raw: completeRes,
    };
  } catch (err) {
    // Only discard server-side chunks on explicit user cancel or fatal format error.
    // On network/transient failures, keep the session alive so Retry resumes uploaded parts.
    const msg = err instanceof Error ? err.message : 'Upload failed.';
    const shouldDiscard =
      Boolean(signal?.aborted) ||
      /cancelled|maximum file size|invalid|not have a valid|unsupported/i.test(msg);
    if (uploadId && shouldDiscard && BACKEND_CONNECTED) {
      fetch(`/api/uploads/multipart/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'fetch',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      }).catch(() => {});
    }
    const preservedPct = file.size > 0 ? Math.min(99, Math.round((lastLoadedBytes / file.size) * 100)) : 0;
    onProgress?.({
      fileName: displayName,
      fileSize: file.size,
      loadedBytes: shouldDiscard ? 0 : lastLoadedBytes,
      percent: shouldDiscard ? 0 : preservedPct,
      phase: 'error',
      error: msg,
    });
    throw err;
  }
}
