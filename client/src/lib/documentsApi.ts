export interface ApiDocument {
  id: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  status: "uploaded" | "failed";
  lifecycleStatus?: "uploaded" | "processing" | "ready" | "deleting" | "deleted" | "failed";
  processingProgress?: {
    stage?: "extracting_text" | "chunking" | "generating_embeddings" | "storing_in_pinecone" | "verifying" | "ready" | "failed";
    startedAt?: string;
    stageStartedAt?: string;
    totalChunks: number;
    completedChunks: number;
    failedChunks: number;
    error?: string;
  };
  deletionStatus?: "active" | "pending";
  storageAvailable?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiStorageUsage {
  totalDocuments: number;
  totalStorageBytes: number;
  totalStorageMegabytes: number;
}

export interface RagRetrievalChunk {
  text: string;
  documentId: string;
  fileName: string;
  chunkId: string;
  chunkIndex: number;
  score: number;
  pageNumber?: number;
}

export interface RagCitation {
  documentId: string;
  fileName: string;
  chunkId: string;
  chunkIndex: number;
  score: number;
  pageNumber?: number;
}

export interface RagQueryResponse {
  success: boolean;
  query?: string;
  answer?: string;
  answerStatus?: "answered" | "no_context";
  citations?: RagCitation[];
  retrieval?: {
    totalResults: number;
    chunks: RagRetrievalChunk[];
  };
  message?: string;
  error?: string;
}

interface ApiResponse {
  success: boolean;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

function apiUrl(path: string) {
  const baseUrl = (process.env.NEXT_PUBLIC_BACKEND_URL?.trim() || (
    process.env.NODE_ENV === "development" ? "http://localhost:5000" : ""
  )).replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("Set NEXT_PUBLIC_BACKEND_URL in client/.env.local to connect the backend.");
  }
  return `${baseUrl}${path}`;
}

function getErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object") {
    const body = payload as { message?: unknown; error?: unknown };
    if (typeof body.message === "string") return body.message;
    if (typeof body.error === "string") return body.error;
  }
  return fallback;
}

async function requestJson<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  const payload = (await response.json().catch(() => null)) as ApiResponse | null;
  if (response.status === 401) {
    throw new Error("Your session expired. Sign in again and retry.");
  }
  if (response.status === 403) {
    throw new Error("You don't have permission to access this resource.");
  }
  if (!response.ok) {
    throw new Error(`Server returned ${response.status}: ${getErrorMessage(payload, "Unknown error")}`);
  }
  if (!payload?.success) {
    throw new Error(getErrorMessage(payload, "The document request failed."));
  }
  return payload as T;
}

export async function getApiHealth() {
  const response = await fetch(apiUrl("/api/health"));
  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; upload?: { maxFileSizeBytes?: number } }
    | null;
  if (!response.ok || !payload?.success) {
    throw new Error("The document service is unavailable.");
  }
  return payload;
}

/** Runs a private RAG query with the active Clerk session token. */
export async function queryRag(
  token: string,
  query: string,
  documentIds?: string[],
  mode: "answer" | "retrieval" = "answer",
) {
  const response = await fetch(apiUrl("/api/rag/query"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    // Identity and namespace are resolved and authorized by the backend.
    body: JSON.stringify({ query, mode, ...(documentIds?.length ? { documentIds } : {}) }),
  });
  const payload = (await response.json().catch(() => null)) as RagQueryResponse | null;
  return { status: response.status, payload };
}

export async function getDocuments(token: string) {
  return requestJson<{ documents: ApiDocument[]; storageUsage: ApiStorageUsage }>(
    "/api/documents",
    token,
  );
}

export async function uploadPdf(
  token: string,
  file: File,
  onProgress: (progress: number) => void,
): Promise<ApiDocument> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const formData = new FormData();
    formData.append("files", file);

    request.open("POST", apiUrl("/api/documents/upload"));
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onerror = () => reject(new Error("Could not reach the document service."));
    request.onabort = () => reject(new Error("Upload was cancelled."));
    request.onload = () => {
      let payload: {
        success?: boolean;
        message?: string;
        error?: string;
        results?: Array<{
          success?: boolean;
          document?: ApiDocument;
          error?: string;
          fileName?: string;
        }>;
      } | null = null;
      try {
        payload = JSON.parse(request.responseText);
      } catch {
        reject(new Error("The document service returned an invalid response."));
        return;
      }

      if (request.status === 401) {
        reject(new Error("Your session expired. Sign in again and retry."));
        return;
      }
      if (request.status < 200 || request.status >= 300 || !payload?.success) {
        reject(new Error(getErrorMessage(payload, "The file upload failed.")));
        return;
      }

      const result = payload.results?.[0];
      if (!result?.success || !result.document) {
        reject(new Error(result?.error ?? payload.message ?? "The file upload failed."));
        return;
      }
      resolve(result.document);
    };
    request.send(formData);
  });
}

export async function getDocumentDownloadUrl(
  token: string,
  documentId: string,
) {
  const payload = await requestJson<{ url: string }>(
    `/api/documents/${encodeURIComponent(documentId)}/download`,
    token,
  );
  return payload.url;
}

export async function getDocumentPreviewUrl(token: string, documentId: string) {
  const payload = await requestJson<{ url: string }>(
    `/api/documents/${encodeURIComponent(documentId)}/preview`,
    token,
  );
  return payload.url;
}

export async function deleteDocument(token: string, documentId: string) {
  await requestJson(
    `/api/documents/${encodeURIComponent(documentId)}`,
    token,
    { method: "DELETE" },
  );
}
