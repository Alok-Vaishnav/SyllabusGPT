import "dotenv/config";
import { createEmbeddingService } from "../src/services/embeddingService.js";

try {
  const service = createEmbeddingService({
    geminiApiKey: process.env.GEMINI_API_KEY,
    geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL,
    geminiEmbeddingDimensions: process.env.GEMINI_EMBEDDING_DIMENSIONS
      ? Number(process.env.GEMINI_EMBEDDING_DIMENSIONS)
      : 1024,
  });
  const embedding = await service.generateEmbedding(
    "SyllabusGPT sample sentence for testing text embeddings.",
  );
  console.log(`Gemini embedding check succeeded. Dimension: ${embedding.length}.`);
} catch {
  console.error("Gemini embedding check failed.");
  process.exitCode = 1;
}
