import { GoogleGenAI } from "@google/genai";

export function createEmbeddingService(config, clientOverride) {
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

  return {
    async generateEmbedding(text) {
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("Embedding input must be a non-empty string.");
      }

      let response;
      try {
        response = await client.models.embedContent({
          model,
          contents: text.trim(),
          config: { outputDimensionality: dimensions },
        });
      } catch (error) {
        throw createSafeApiError(error);
      }

      const values = response?.embeddings?.[0]?.values;
      if (
        !Array.isArray(values)
        || values.length !== dimensions
        || !values.every((value) => typeof value === "number" && Number.isFinite(value))
      ) {
        throw new Error(`Gemini returned an invalid embedding; expected ${dimensions} finite numeric values.`);
      }

      return values;
    },
  };
}

function createSafeApiError(error) {
  const status = Number(error?.status ?? error?.code);
  const message = typeof error?.message === "string" ? error.message : "";
  if (status === 429 || /rate.?limit|resource_exhausted/i.test(message)) {
    return new Error("Gemini embedding rate limit reached. Retry the request later.");
  }
  if (status === 401 || status === 403) {
    return new Error("Gemini API authentication failed. Check GEMINI_API_KEY.");
  }
  if (Number.isInteger(status) && status >= 400 && status < 600) {
    return new Error(`Gemini embedding API request failed with status ${status}.`);
  }
  return new Error("Gemini embedding API request failed.");
}
