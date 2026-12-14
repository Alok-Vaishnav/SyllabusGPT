import mongoose from "mongoose";
import Document from "../models/Document.js";

const MAX_QUERY_LENGTH = 4000;
const MAX_SELECTED_DOCUMENTS = 100;

export class RetrievalError extends Error {
  constructor(message, status = 500, code = "RETRIEVAL_FAILED") {
    super(message);
    this.name = "RetrievalError";
    this.status = status;
    this.code = code;
  }
}

export function normalizeRetrievalQuery(query) {
  if (typeof query !== "string") {
    throw new RetrievalError("A question is required.", 400, "INVALID_QUERY");
  }
  const normalized = query.trim().replace(/\s+/g, " ");
  if (!normalized) {
    throw new RetrievalError("A question is required.", 400, "INVALID_QUERY");
  }
  if (normalized.length > MAX_QUERY_LENGTH) {
    throw new RetrievalError(`Question must be ${MAX_QUERY_LENGTH} characters or fewer.`, 400, "QUERY_TOO_LONG");
  }
  return normalized;
}

export function normalizeDocumentIds(documentIds) {
  if (documentIds === undefined) return undefined;
  if (!Array.isArray(documentIds) || documentIds.length === 0 || documentIds.length > MAX_SELECTED_DOCUMENTS) {
    throw new RetrievalError(
      `documentIds must contain between 1 and ${MAX_SELECTED_DOCUMENTS} document IDs.`,
      400,
      "INVALID_DOCUMENT_IDS",
    );
  }
  if (documentIds.some((id) => typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) {
    throw new RetrievalError("One or more document IDs are invalid.", 400, "INVALID_DOCUMENT_IDS");
  }
  return [...new Set(documentIds.map((id) => new mongoose.Types.ObjectId(id).toString()))];
}

export function createRetrievalService({
  embeddingService,
  pinecone,
  DocumentModel = Document,
  topK = 3,
  config = {},
}) {
  if (!Number.isInteger(topK) || topK < 1 || topK > 100) {
    throw new Error("RAG_TOP_K must be an integer between 1 and 100.");
  }

  const geminiEmbeddingModel = config.geminiEmbeddingModel || "gemini-embedding-2";
  const geminiEmbeddingDimensions = config.geminiEmbeddingDimensions || 1024;
  const pineconeIndexName = config.pineconeIndexName || "syllabusgpt";

  return {
    async retrieve({ query, clerkId, documentIds }) {
      const startTime = Date.now();
      console.log("");
      console.log("RETRIEVAL STARTED");
      console.log("- Authenticated user: verified");
      console.log("- Query length:", typeof query === "string" ? query.length : 0);
      console.log("- Document scope:", documentIds ? "selected authorized documents" : "all eligible user documents");
      console.log("- Top K:", topK);

      const normalizedQuery = normalizeRetrievalQuery(query);
      if (typeof clerkId !== "string" || !clerkId.trim()) {
        throw new RetrievalError("Authentication is required.", 401, "UNAUTHENTICATED");
      }
      const selectedIds = normalizeDocumentIds(documentIds);
      const documentFilter = {
        clerkId,
        status: "uploaded",
        $or: [
          { lifecycleStatus: "ready" },
          { lifecycleStatus: { $exists: false } },
        ],
        deletionStatus: { $ne: "pending" },
        mimeType: "application/pdf",
        ...(selectedIds ? { _id: { $in: selectedIds } } : {}),
      };

      let documents;
      try {
        documents = await DocumentModel.find(documentFilter)
          .select("_id fileName")
          .lean();
      } catch {
        throw new RetrievalError("Unable to load your documents.", 503, "DOCUMENTS_UNAVAILABLE");
      }

      console.log("- User Documents Found:", documents.length);

      if (selectedIds && documents.length !== selectedIds.length) {
        // Same response for missing, pending, failed, and foreign IDs.
        throw new RetrievalError("One or more selected documents are unavailable.", 404, "DOCUMENTS_UNAVAILABLE");
      }

      if (documents.length === 0) {
        console.log("- No eligible documents for retrieval");
        console.log("RETRIEVAL COMPLETED: NO_DOCUMENTS");
        return { query: normalizedQuery, chunks: [], totalResults: 0 };
      }

      if (!embeddingService || !pinecone) {
        throw new RetrievalError("Retrieval is not configured.", 503, "RETRIEVAL_UNAVAILABLE");
      }

      const namespaces = documents.map((doc) => String(doc._id));
      console.log("- Namespaces to search:", namespaces.length);

      // Generate embedding for the query
      console.log("");
      console.log("QUERY EMBEDDING");
      console.log("- Model:", geminiEmbeddingModel);
      console.log("- Expected Dimension:", geminiEmbeddingDimensions);

      let queryVector;
      const embeddingStart = Date.now();
      try {
        // Ingestion embeds raw chunks, so keep query input raw and compatible.
        queryVector = await embeddingService.generateEmbedding(normalizedQuery);
        const embeddingTime = Date.now() - embeddingStart;
        console.log("- Embedding Generated: YES");
        console.log("- Embedding Dimension:", queryVector.length);
        console.log("- Embedding Time:", `${embeddingTime}ms`);
      } catch (error) {
        console.error("- Embedding Failed:", safeErrorCode(error));
        throw new RetrievalError("Question embedding is temporarily unavailable.", 503, "EMBEDDING_UNAVAILABLE");
      }

      // Search Pinecone
      console.log("");
      console.log("PINECONE SEARCH");
      console.log("- Index:", pineconeIndexName);
      console.log("- Vector Field: chunk_vector");
      console.log("- Total Namespaces:", namespaces.length);

      const matchesByDocument = await Promise.all(documents.map(async (document) => {
        const documentId = String(document._id);
        const searchStart = Date.now();
        try {
          const result = await pinecone.searchChunks(queryVector, { namespace: documentId, topK });
          const searchTime = Date.now() - searchStart;
          console.log("- Authorized namespace search complete:", `${result.matches.length} matches (${searchTime}ms)`);
          return { document, documentId, matches: result.matches || [] };
        } catch (error) {
          console.error("- Authorized namespace search failed:", safeErrorCode(error));
          throw new RetrievalError("Document search is temporarily unavailable.", 503, "PINECONE_UNAVAILABLE");
        }
      }));

      const uniqueChunks = new Map();
      for (const { document, documentId, matches } of matchesByDocument) {
        for (const match of matches) {
          const score = Number(match?._score);
          const chunkIndex = Number(match?.chunkIndex);
          if (
            match?.documentId !== documentId
            || typeof match?.text !== "string"
            || !match.text.trim()
            || !Number.isFinite(score)
            || !Number.isInteger(chunkIndex)
          ) {
            continue;
          }

          const key = `${documentId}:${match._id ?? chunkIndex}`;
          if (uniqueChunks.has(key)) continue;
          uniqueChunks.set(key, {
            chunkId: match._id ?? key,
            text: match.text,
            documentId,
            fileName: document.fileName,
            chunkIndex,
            score,
          });
        }
      }

      const chunks = [...uniqueChunks.values()]
        .sort((left, right) => right.score - left.score)
        .slice(0, topK);

      console.log("");
      console.log("RETRIEVAL RESULTS");
      console.log("- Total Matches Found:", uniqueChunks.size);
      console.log("- Top K Returned:", chunks.length);

      if (chunks.length > 0) {
        console.log("");
        console.log("TOP CHUNKS:");
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const score = chunk.score.toFixed(4);
          console.log(`- Result ${i + 1}:`);
          console.log(`  - Score: ${score}`);
          console.log(`  - Chunk Index: ${chunk.chunkIndex}`);
        }
      } else {
        console.log("- No relevant chunks found");
      }

      const totalTime = Date.now() - startTime;
      console.log("");
      console.log("RETRIEVAL SUMMARY");
      console.log("- Total Time:", `${totalTime}ms`);
      console.log("- Status:", chunks.length > 0 ? "SUCCESS" : "NO_RESULTS");
      console.log("RETRIEVAL COMPLETED");

      return { query: normalizedQuery, chunks, totalResults: chunks.length };
    },
  };
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "PROVIDER_FAILED";
}
