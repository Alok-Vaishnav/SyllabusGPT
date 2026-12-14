import dotenv from "dotenv";

dotenv.config();

const positiveNumber = (name, value, fallback, { integer = false } = {}) => {
  const parsed = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || (integer && !Number.isInteger(parsed))) {
    throw new Error(`Invalid ${name}: expected a positive ${integer ? "integer" : "number"}.`);
  }
  return parsed;
};

export function loadConfig(env = process.env) {
  const required = [
    "PORT",
    "CLIENT_URL",
    "MONGODB_URI",
    "CLERK_SECRET_KEY",
  ];
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

  const hasConnectionString = Boolean(env.AZURE_STORAGE_CONNECTION_STRING?.trim());
  const hasAccountCredentials = Boolean(
    env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || env.AZURE_STORAGE_ACCOUNT_KEY?.trim(),
  );
  if (hasConnectionString && hasAccountCredentials) {
    throw new Error(
      "Configure Azure storage with either AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT_NAME and AZURE_STORAGE_ACCOUNT_KEY, not both.",
    );
  }
  if (
    !hasConnectionString &&
    (!env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || !env.AZURE_STORAGE_ACCOUNT_KEY?.trim())
  ) {
    throw new Error(
      "Configure AZURE_STORAGE_CONNECTION_STRING or both AZURE_STORAGE_ACCOUNT_NAME and AZURE_STORAGE_ACCOUNT_KEY.",
    );
  }

  const connectionStringCredentials = hasConnectionString
    ? parseAzureConnectionString(env.AZURE_STORAGE_CONNECTION_STRING)
    : null;
  if (hasConnectionString && !connectionStringCredentials) {
    throw new Error(
      "AZURE_STORAGE_CONNECTION_STRING must be an account connection string containing AccountName and AccountKey so the API can generate SAS URLs.",
    );
  }

  const port = positiveNumber("PORT", env.PORT, undefined, { integer: true });
  const maxFileSizeMb = positiveNumber("MAX_FILE_SIZE_MB", env.MAX_FILE_SIZE_MB, 10);
  const maxFilesPerUpload = positiveNumber(
    "MAX_FILES_PER_UPLOAD",
    env.MAX_FILES_PER_UPLOAD,
    10,
    { integer: true },
  );
  const downloadUrlTtlSeconds = positiveNumber(
    "DOWNLOAD_URL_TTL_SECONDS",
    env.DOWNLOAD_URL_TTL_SECONDS,
    300,
    { integer: true },
  );
  const azureStorageContainerName =
    env.AZURE_STORAGE_CONTAINER_NAME?.trim() || "syllabusgpt-documents";
  if (!/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(azureStorageContainerName)) {
    throw new Error(
      "AZURE_STORAGE_CONTAINER_NAME must be 3-63 lowercase letters, numbers, or hyphens and start/end with a letter or number.",
    );
  }

  let clientUrl;
  try {
    clientUrl = new URL(env.CLIENT_URL);
  } catch {
    throw new Error("CLIENT_URL must be a valid URL.");
  }
  if (!["http:", "https:"].includes(clientUrl.protocol)) {
    throw new Error("CLIENT_URL must use HTTP or HTTPS.");
  }
  if (downloadUrlTtlSeconds > 3600) {
    throw new Error("DOWNLOAD_URL_TTL_SECONDS must not exceed 3600.");
  }

  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || "";
  const pineconeIndexName = env.PINECONE_INDEX_NAME?.trim() || "syllabusgpt";
  const pineconeHost = env.PINECONE_HOST?.trim() || "";
  const geminiApiKey = env.GEMINI_API_KEY?.trim() || "";
  const geminiGenerationApiKey = env.GEMINI_GENERATION_API_KEY?.trim() || geminiApiKey;
  const geminiEmbeddingModel = env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-2";
  const geminiEmbeddingDimensions = positiveNumber(
    "GEMINI_EMBEDDING_DIMENSIONS",
    env.GEMINI_EMBEDDING_DIMENSIONS,
    1024,
    { integer: true },
  );
  const ragTopK = positiveNumber("RAG_TOP_K", env.RAG_TOP_K, 3, { integer: true });
  if (ragTopK > 100) {
    throw new Error("Invalid RAG_TOP_K: expected an integer no greater than 100.");
  }
  const ragMinRelevanceScore = env.RAG_MIN_RELEVANCE_SCORE === undefined || env.RAG_MIN_RELEVANCE_SCORE === ""
    ? 0.55
    : Number(env.RAG_MIN_RELEVANCE_SCORE);
  if (!Number.isFinite(ragMinRelevanceScore) || ragMinRelevanceScore < 0 || ragMinRelevanceScore > 1) {
    throw new Error("Invalid RAG_MIN_RELEVANCE_SCORE: expected a number between 0 and 1.");
  }
  const geminiGenerationTimeoutMs = positiveNumber(
    "GEMINI_GENERATION_TIMEOUT_MS",
    env.GEMINI_GENERATION_TIMEOUT_MS,
    60_000,
    { integer: true },
  );

  return Object.freeze({
    port,
    clientUrl: clientUrl.origin,
    mongodbUri: env.MONGODB_URI,
    clerkSecretKey: env.CLERK_SECRET_KEY,
    azureStorageConnectionString: env.AZURE_STORAGE_CONNECTION_STRING?.trim() || "",
    azureStorageAccountName:
      connectionStringCredentials?.accountName || env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || "",
    azureStorageAccountKey:
      connectionStringCredentials?.accountKey || env.AZURE_STORAGE_ACCOUNT_KEY?.trim() || "",
    azureStorageContainerName,
    maxFileSizeMb,
    maxFileSizeBytes: Math.floor(maxFileSizeMb * 1024 * 1024),
    maxFilesPerUpload,
    downloadUrlTtlSeconds,
    pineconeApiKey,
    pineconeIndexName,
    pineconeHost,
    geminiApiKey,
    geminiGenerationApiKey,
    geminiEmbeddingModel,
    geminiEmbeddingDimensions,
    ragTopK,
    geminiGenerationModel: env.GEMINI_GENERATION_MODEL?.trim() || "gemini-3.8-flash",
    geminiGenerationTimeoutMs,
    ragMinRelevanceScore,
  });
}

function parseAzureConnectionString(connectionString) {
  const values = new Map(
    connectionString.split(";").flatMap((entry) => {
      const separator = entry.indexOf("=");
      return separator < 0
        ? []
        : [[entry.slice(0, separator).trim().toLowerCase(), entry.slice(separator + 1).trim()]];
    }),
  );
  const accountName = values.get("accountname");
  const accountKey = values.get("accountkey");
  return accountName && accountKey ? { accountName, accountKey } : null;
}

