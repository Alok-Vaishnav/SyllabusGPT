import mongoose from "mongoose";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { createAzureBlobService } from "./services/azureBlobService.js";
import { createPineconeService } from "./services/pineconeService.js";
import { createEmbeddingService } from "./services/embeddingService.js";
import { createGeminiGenerationService } from "./services/geminiGenerationService.js";

const config = loadConfig();
const storage = createAzureBlobService(config);
const pinecone = config.pineconeApiKey ? createPineconeService(config) : null;
const embeddingService = config.geminiApiKey ? createEmbeddingService(config) : null;
const generationService = config.geminiGenerationApiKey ? createGeminiGenerationService(config) : null;

async function start() {
  try {
    await mongoose.connect(config.mongodbUri);
    console.log("MongoDB connected");
    await storage.ensurePrivateContainer();
    console.log("Cloud storage connected");
    if (pinecone) {
      await pinecone.verifyConnection();
    } else {
      console.log("Pinecone: Not configured (PINECONE_API_KEY not set)");
    }
  } catch (error) {
    console.error("Service startup failed", safeErrorCode(error));
    await mongoose.disconnect().catch(() => undefined);
    process.exitCode = 1;
    return;
  }

  let embeddingStatus = "NOT CONFIGURED";
  if (embeddingService) {
    try {
      const embedding = await embeddingService.generateEmbedding(
        "SyllabusGPT backend connectivity check.",
      );
      embeddingStatus = `CONNECTED (${embedding.length} dimensions)`;
    } catch {
      embeddingStatus = "NOT CONNECTED";
      console.error("Gemini embedding connectivity check failed.");
    }
  }

  const app = createApp({ config, storage, pinecone, embeddingService, generationService });
  const server = app.listen(config.port, () => {
    console.log(`SyllabusGPT API listening on port ${config.port}`);
    console.log("RAG Pipeline Status:");
    console.log("  - PDF Text Extraction: ENABLED");
    console.log("  - Text Chunking: ENABLED");
    console.log("  - Embedding API:", embeddingStatus);
    console.log("  - Gemini answer generation:", generationService ? `CONFIGURED (${config.geminiGenerationModel})` : "NOT CONFIGURED");
    console.log("  - Pinecone Database:", pinecone ? "CONNECTED" : "NOT CONFIGURED");
  });

  const shutdown = async () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "DATABASE_CONNECTION_FAILED";
}

start();
