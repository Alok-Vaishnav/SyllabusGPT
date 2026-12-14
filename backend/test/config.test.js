import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";

const validEnv = {
  PORT: "4000",
  CLIENT_URL: "http://localhost:5173",
  MONGODB_URI: "mongodb://localhost:27017/syllabusgpt",
  CLERK_SECRET_KEY: "test-secret",
  AZURE_STORAGE_ACCOUNT_NAME: "testaccount",
  AZURE_STORAGE_ACCOUNT_KEY: "test-key",
  AZURE_STORAGE_CONTAINER_NAME: "syllabusgpt-documents",
};

test("uses safe defaults for optional upload settings", () => {
  const config = loadConfig(validEnv);
  assert.equal(config.maxFileSizeBytes, 10 * 1024 * 1024);
  assert.equal(config.downloadUrlTtlSeconds, 300);
  assert.equal(config.maxFilesPerUpload, 10);
  assert.equal(config.geminiApiKey, "");
  assert.equal(config.geminiEmbeddingModel, "gemini-embedding-2");
  assert.equal(config.geminiEmbeddingDimensions, 1024);
  assert.equal(config.ragTopK, 3);
  assert.equal(config.geminiGenerationModel, "gemini-3.8-flash");
  assert.equal(config.geminiGenerationTimeoutMs, 60_000);
  assert.equal(config.geminiGenerationApiKey, "");
  assert.equal(config.ragMinRelevanceScore, 0.55);
});

test("parses configured upload settings and normalizes frontend origin", () => {
  const config = loadConfig({
    ...validEnv,
    CLIENT_URL: "https://app.example.test/path",
    MAX_FILE_SIZE_MB: "12",
    DOWNLOAD_URL_TTL_SECONDS: "120",
    MAX_FILES_PER_UPLOAD: "4",
  });
  assert.equal(config.clientUrl, "https://app.example.test");
  assert.equal(config.maxFileSizeBytes, 12 * 1024 * 1024);
  assert.equal(config.downloadUrlTtlSeconds, 120);
  assert.equal(config.maxFilesPerUpload, 4);
});

test("configures retrieval top K with a safe bounded integer", () => {
  assert.equal(loadConfig({ ...validEnv, RAG_TOP_K: "5" }).ragTopK, 5);
  assert.throws(() => loadConfig({ ...validEnv, RAG_TOP_K: "0" }), /RAG_TOP_K/);
  assert.throws(() => loadConfig({ ...validEnv, RAG_TOP_K: "101" }), /RAG_TOP_K/);
  assert.throws(() => loadConfig({ ...validEnv, RAG_TOP_K: "2.5" }), /RAG_TOP_K/);
});

test("validates Gemini generation settings and retrieval relevance cutoff", () => {
  const config = loadConfig({
    ...validEnv,
    GEMINI_GENERATION_MODEL: "gemini-3.8-flash",
    GEMINI_GENERATION_TIMEOUT_MS: "12000",
    RAG_MIN_RELEVANCE_SCORE: "0.65",
  });
  assert.equal(config.geminiGenerationModel, "gemini-3.8-flash");
  assert.equal(config.geminiGenerationTimeoutMs, 12_000);
  assert.equal(config.ragMinRelevanceScore, 0.65);
  assert.throws(() => loadConfig({ ...validEnv, GEMINI_GENERATION_TIMEOUT_MS: "1.5" }), /positive integer/);
  assert.throws(() => loadConfig({ ...validEnv, RAG_MIN_RELEVANCE_SCORE: "1.1" }), /between 0 and 1/);
  assert.throws(() => loadConfig({ ...validEnv, RAG_MIN_RELEVANCE_SCORE: "NaN" }), /between 0 and 1/);
});

test("loads Gemini embedding settings without requiring the optional API key", () => {
  const config = loadConfig({
    ...validEnv,
    GEMINI_API_KEY: "test-gemini-key",
    GEMINI_EMBEDDING_MODEL: "gemini-embedding-2",
    GEMINI_EMBEDDING_DIMENSIONS: "1024",
  });

  assert.equal(config.geminiApiKey, "test-gemini-key");
  assert.equal(config.geminiGenerationApiKey, "test-gemini-key");
  assert.equal(config.geminiEmbeddingModel, "gemini-embedding-2");
  assert.equal(config.geminiEmbeddingDimensions, 1024);
});

test("uses a generation-specific Gemini key when configured", () => {
  const config = loadConfig({
    ...validEnv,
    GEMINI_API_KEY: "embedding-key",
    GEMINI_GENERATION_API_KEY: "generation-key",
  });
  assert.equal(config.geminiApiKey, "embedding-key");
  assert.equal(config.geminiGenerationApiKey, "generation-key");
});

test("accepts an Azure connection string instead of account credentials", () => {
  const { AZURE_STORAGE_ACCOUNT_NAME, AZURE_STORAGE_ACCOUNT_KEY, ...connectionStringEnv } = validEnv;
  const accountKey = Buffer.from("connection-string-key").toString("base64");
  const config = loadConfig({
    ...connectionStringEnv,
    AZURE_STORAGE_CONNECTION_STRING:
      `DefaultEndpointsProtocol=https;AccountName=testaccount;AccountKey=${accountKey};EndpointSuffix=core.windows.net`,
  });
  assert.equal(config.azureStorageAccountName, "testaccount");
  assert.equal(config.azureStorageAccountKey, accountKey);
});

test("rejects incomplete or unsafe configuration", () => {
  assert.throws(() => loadConfig({ ...validEnv, CLERK_SECRET_KEY: "" }), /CLERK_SECRET_KEY/);
  assert.throws(
    () => loadConfig({ ...validEnv, AZURE_STORAGE_ACCOUNT_KEY: "" }),
    /AZURE_STORAGE_CONNECTION_STRING/,
  );
  const { AZURE_STORAGE_ACCOUNT_NAME, AZURE_STORAGE_ACCOUNT_KEY, ...connectionStringOnlyEnv } = validEnv;
  assert.throws(
    () => loadConfig({
      ...connectionStringOnlyEnv,
      AZURE_STORAGE_CONNECTION_STRING: "BlobEndpoint=https://account.blob.core.windows.net/;SharedAccessSignature=sas",
    }),
    /containing AccountName and AccountKey/,
  );
  assert.throws(
    () => loadConfig({
      ...validEnv,
      AZURE_STORAGE_CONNECTION_STRING: "DefaultEndpointsProtocol=https;AccountName=testaccount;AccountKey=key",
    }),
    /not both/,
  );
  assert.throws(
    () => loadConfig({ ...validEnv, DOWNLOAD_URL_TTL_SECONDS: "3601" }),
    /must not exceed 3600/,
  );
  assert.throws(
    () => loadConfig({ ...validEnv, MAX_FILES_PER_UPLOAD: "1.5" }),
    /positive integer/,
  );
  assert.throws(
    () => loadConfig({ ...validEnv, GEMINI_EMBEDDING_DIMENSIONS: "1024.5" }),
    /positive integer/,
  );
});
