import { Router } from "express";
import { RetrievalError, normalizeDocumentIds, normalizeRetrievalQuery } from "../services/retrievalService.js";

const ALLOWED_BODY_FIELDS = new Set(["query", "documentIds"]);

export function createRagRouter({ authenticate, retrievalService }) {
  const router = Router();
  router.use(authenticate);

  router.post("/query", async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ success: false, error: "A JSON request body is required." });
    }
    if (Object.keys(body).some((key) => !ALLOWED_BODY_FIELDS.has(key))) {
      return res.status(400).json({
        success: false,
        error: "Only query and documentIds are accepted.",
      });
    }

    try {
      const query = normalizeRetrievalQuery(body.query);
      const documentIds = normalizeDocumentIds(body.documentIds);
      if (!retrievalService) {
        throw new RetrievalError("Retrieval is not configured.", 503, "RETRIEVAL_UNAVAILABLE");
      }
      const retrieval = await retrievalService.retrieve({
        query,
        documentIds,
        clerkId: req.authenticatedUser.clerkId,
      });
      return res.json({
        success: true,
        query: retrieval.query,
        retrieval: {
          totalResults: retrieval.totalResults,
          chunks: retrieval.chunks,
        },
        ...(retrieval.totalResults === 0
          ? { message: "No relevant information was found in your uploaded documents." }
          : {}),
      });
    } catch (error) {
      if (error instanceof RetrievalError) {
        return res.status(error.status).json({ success: false, error: error.message });
      }
      // Do not log query text, credentials, or document contents.
      console.error("RAG query failed", safeErrorCode(error));
      return res.status(503).json({
        success: false,
        error: "Document retrieval is temporarily unavailable.",
      });
    }
  });

  return router;
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "RETRIEVAL_FAILED";
}
