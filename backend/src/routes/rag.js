import { Router } from "express";
import { RetrievalError, normalizeDocumentIds, normalizeRetrievalQuery } from "../services/retrievalService.js";
import { GeminiGenerationError } from "../services/geminiGenerationService.js";

const ALLOWED_BODY_FIELDS = new Set(["query", "documentIds", "mode"]);
const NO_CONTEXT_ANSWER = "Your uploaded documents do not contain enough information to answer that question.";

export function createRagRouter({ authenticate, retrievalService, generationService, minRelevanceScore = 0.55 }) {
  const router = Router();
  router.use(authenticate);

  router.post("/query", async (req, res) => {
    const startTime = Date.now();
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ success: false, error: "A JSON request body is required." });
    }
    if (Object.keys(body).some((key) => !ALLOWED_BODY_FIELDS.has(key))) {
      return res.status(400).json({
        success: false,
        error: "Only query, documentIds, and mode are accepted.",
      });
    }

    try {
      const query = normalizeRetrievalQuery(body.query);
      const documentIds = normalizeDocumentIds(body.documentIds);
      const mode = body.mode ?? "answer";
      if (mode !== "answer" && mode !== "retrieval") {
        return res.status(400).json({ success: false, error: "mode must be 'answer' or 'retrieval'." });
      }
      if (!retrievalService) {
        throw new RetrievalError("Retrieval is not configured.", 503, "RETRIEVAL_UNAVAILABLE");
      }
      const retrieval = await retrievalService.retrieve({
        query,
        documentIds,
        clerkId: req.authenticatedUser.clerkId,
      });

      if (mode === "retrieval") {
        const totalTime = Date.now() - startTime;
        console.log("RAG RETRIEVAL-ONLY SUMMARY", `(${totalTime}ms)`, `chunks=${retrieval.totalResults}`);
        return res.json({
          success: true,
          query: retrieval.query,
          retrieval: { totalResults: retrieval.totalResults, chunks: retrieval.chunks },
          ...(retrieval.totalResults === 0 ? { message: NO_CONTEXT_ANSWER } : {}),
        });
      }

      const relevantChunks = (retrieval.chunks || []).filter((chunk) =>
        Number.isFinite(Number(chunk.score)) && Number(chunk.score) >= minRelevanceScore,
      );
      const citations = relevantChunks.map((chunk) => ({
        documentId: chunk.documentId,
        fileName: chunk.fileName,
        chunkId: chunk.chunkId,
        chunkIndex: chunk.chunkIndex,
        score: chunk.score,
        ...(Number.isInteger(chunk.pageNumber) ? { pageNumber: chunk.pageNumber } : {}),
      }));
      let answer = NO_CONTEXT_ANSWER;
      let answerStatus = "no_context";

      if (relevantChunks.length > 0) {
        if (!generationService) {
          throw new RetrievalError("Answer generation is not configured.", 503, "GENERATION_UNAVAILABLE");
        }
        answer = await generationService.generateAnswer({ question: query, chunks: relevantChunks });
        answerStatus = "answered";
      }

      const totalTime = Date.now() - startTime;
      console.log("");
      console.log("RAG ANSWER SUMMARY");
      console.log("- Total Request Time:", `${totalTime}ms`);
      console.log("- Relevant Chunks:", relevantChunks.length);
      console.log("- Answer Status:", answerStatus);

      return res.json({
        success: true,
        query: retrieval.query,
        answer,
        answerStatus,
        citations,
        retrieval: {
          totalResults: relevantChunks.length,
          chunks: relevantChunks,
        },
        ...(answerStatus === "no_context" ? { message: NO_CONTEXT_ANSWER } : {}),
      });
    } catch (error) {
      const totalTime = Date.now() - startTime;
      if (error instanceof RetrievalError || error instanceof GeminiGenerationError) {
        console.error("");
        console.error("RAG ROUTE ERROR:", error.message);
        console.error("- Total Request Time:", `${totalTime}ms`);
        return res.status(error.status).json({ success: false, error: error.message });
      }
      // Do not log query text, credentials, or document contents.
      console.error("RAG query failed", safeErrorCode(error));
      console.error("- Total Request Time:", `${totalTime}ms`);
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
