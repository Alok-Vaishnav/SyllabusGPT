import { GoogleGenAI } from "@google/genai";

const DEFAULT_CONCURRENCY = 3;
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 250;
const MAX_RETRY_DELAY_MS = 4_000;

export function createEmbeddingService(config, clientOverride, options = {}) {
  const apiKey = config.geminiApiKey?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required to generate embeddings.");
  }

  const model = config.geminiEmbeddingModel?.trim() || "gemini-embedding-2";
  const dimensions = config.geminiEmbeddingDimensions ?? 1024;
  if (!Number.isInteger(dimensions) || dimensions <= 0) {
    throw new Error("GEMINI_EMBEDDING_DIMENSIONS must be a positive integer.");
  }

  const client = clientOverride ?? new GoogleGenAI({ apiKey });
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) {
    throw new Error("Embedding concurrency must be an integer between 1 and 10.");
  }
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const random = options.random || Math.random;

  return {
    async generateEmbedding(text) {
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("Embedding input must be a non-empty string.");
      }
      const result = await embedWithRetry(text.trim());
      return result.values;
    },

    async generateEmbeddings(texts, { onProgress, shouldContinue, concurrency: requestedConcurrency = concurrency } = {}) {
      if (!Array.isArray(texts) || texts.some((text) => typeof text !== "string" || !text.trim())) {
        throw new Error("Embedding inputs must be an array of non-empty strings.");
      }
      if (!Number.isInteger(requestedConcurrency) || requestedConcurrency < 1 || requestedConcurrency > 10) {
        throw new Error("Embedding concurrency must be an integer between 1 and 10.");
      }
      if (texts.length === 0) return { embeddings: [], failures: [], requestCount: 0 };

      const embeddings = new Array(texts.length).fill(null);
      const failures = [];
      let cursor = 0;
      let completedChunks = 0;
      let requestCount = 0;
      const worker = async () => {
        while (true) {
          if (shouldContinue && !await shouldContinue()) return;
          const index = cursor++;
          if (index >= texts.length) return;
          try {
            const result = await embedWithRetry(texts[index].trim());
            embeddings[index] = result.values;
            requestCount += result.attempts;
          } catch (error) {
            requestCount += error.attempts || 1;
            failures.push({ index, code: error.code || "EMBEDDING_FAILED", error });
          } finally {
            completedChunks++;
            await onProgress?.({
              index,
              completedChunks,
              totalChunks: texts.length,
              failedChunks: failures.length,
              requestCount,
            });
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(requestedConcurrency, texts.length) }, worker));
      return { embeddings, failures: failures.sort((a, b) => a.index - b.index), requestCount };
    },
  };

  async function embedWithRetry(text) {
    let attempts = 0;
    while (true) {
      attempts++;
      try {
        const response = await client.models.embedContent({
          model,
          contents: text,
          config: { outputDimensionality: dimensions },
        });
        const values = response?.embeddings?.[0]?.values;
        if (!isValidVector(values, dimensions)) {
          const error = new Error(`Gemini returned an invalid embedding; expected ${dimensions} finite numeric values.`);
          error.code = "INVALID_EMBEDDING";
          error.attempts = attempts;
          throw error;
        }
        return { values, attempts };
      } catch (providerError) {
        const error = providerError.code === "INVALID_EMBEDDING"
          ? providerError
          : createSafeApiError(providerError);
        error.attempts = attempts;
        if (!isRetryable(error) || attempts >= MAX_RETRIES) throw error;
        await sleep(retryDelayMs(error, attempts, random));
      }
    }
  }
}

function createSafeApiError(error) {
  const rawStatus = error?.status ?? error?.code;
  const status = Number(rawStatus);
  const message = typeof error?.message === "string" ? error.message : "";
  const resolvedStatus = Number.isInteger(status)
    ? status
    : /resource_exhausted|rate.?limit/i.test(`${error?.code || ""} ${message}`)
      ? 429
      : undefined;
  const safe = new Error(
    resolvedStatus === 401 || resolvedStatus === 403
      ? "Gemini API authentication failed. Check GEMINI_API_KEY."
      : resolvedStatus === 404
        ? "Gemini embedding model was not found. Check GEMINI_EMBEDDING_MODEL."
        : resolvedStatus === 429
          ? "Gemini embedding rate limit reached."
          : Number.isInteger(resolvedStatus) && resolvedStatus >= 400 && resolvedStatus < 600
            ? `Gemini embedding API request failed with status ${resolvedStatus}.`
            : /fetch failed|network|econnreset|enotfound|eai_again/i.test(message)
              ? "Gemini embedding network request failed."
              : "Gemini embedding API request failed.",
  );
  safe.code = Number.isInteger(resolvedStatus) ? `GEMINI_HTTP_${resolvedStatus}` : "GEMINI_EMBEDDING_FAILED";
  safe.status = resolvedStatus;
  safe.retryAfterMs = readRetryAfter(error);
  return safe;
}

function isValidVector(values, dimensions) {
  return Array.isArray(values)
    && values.length === dimensions
    && values.every((value) => typeof value === "number" && Number.isFinite(value));
}

function isRetryable(error) {
  if (error.code === "INVALID_EMBEDDING" || [401, 403, 404].includes(error.status)) return false;
  return [408, 429, 500, 502, 503, 504].includes(error.status)
    || error.code === "GEMINI_EMBEDDING_FAILED"
    || !error.status;
}

function retryDelayMs(error, attempt, random) {
  const retryAfterMs = error.retryAfterMs;
  if (Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    return Math.min(retryAfterMs, MAX_RETRY_DELAY_MS);
  }
  const exponential = Math.min(BASE_RETRY_DELAY_MS * (2 ** (attempt - 1)), MAX_RETRY_DELAY_MS);
  return Math.round(exponential * (0.5 + random()));
}

function readRetryAfter(error) {
  const headers = error?.headers || error?.response?.headers || error?.sdkHttpResponse?.headers;
  let value;
  if (headers?.get) value = headers.get("retry-after");
  else if (headers && typeof headers === "object") {
    value = headers["retry-after"] ?? headers["Retry-After"];
  }
  if (value === undefined || value === null) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const dateMs = Date.parse(value);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : undefined;
}
