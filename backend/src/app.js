import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { clerkMiddleware } from "@clerk/express";
import { createDocumentsRouter } from "./routes/documents.js";
import { createRagRouter } from "./routes/rag.js";
import { authenticateUser } from "./middleware/authenticate.js";
import { createRetrievalService } from "./services/retrievalService.js";

export function createApp({ config, storage, pinecone, embeddingService, generationService }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors());

  app.use(express.json({ limit: "32kb" }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "SyllabusGPT API is running.",
      health: "/api/health",
    });
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      status: "ok",
      upload: { maxFileSizeBytes: config.maxFileSizeBytes },
    });
  });

  // Clerk middleware is disabled - using manual JWT verification in authenticate middleware
  // This is to work around issues with clerk middleware in dev mode
  app.use(
    "/api/documents",
    createDocumentsRouter({ config, storage, pinecone, embeddingService, authenticate: authenticateUser() }),
  );
  const retrievalService = createRetrievalService({
    embeddingService,
    pinecone,
    topK: config.ragTopK ?? 3,
    config,
  });
  app.use(
    "/api/rag",
    createRagRouter({
      authenticate: authenticateUser(),
      retrievalService,
      generationService,
      minRelevanceScore: config.ragMinRelevanceScore ?? 0.55,
    }),
  );

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && "body" in error) {
      return res.status(400).json({ success: false, error: "Invalid JSON request body." });
    }
    if (error?.name === "MulterError") {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "File exceeds the configured size limit."
        : "Upload exceeds configured limits or contains an unsupported field.";
      return res.status(status).json({ success: false, error: message });
    }
    console.error("Request failed:", error);
    console.error("Error stack:", error?.stack);
    return res.status(500).json({ success: false, error: "An unexpected error occurred." });
  });

  return app;
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "REQUEST_FAILED";
}
