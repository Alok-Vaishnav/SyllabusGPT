function isInspectorEnabled(env = process.env) {
  return env.NODE_ENV !== "production" && env.DEBUG_CHUNKS === "true";
}

function isFullTextEnabled(env = process.env) {
  return isInspectorEnabled(env) && env.DEBUG_FULL_CHUNK_TEXT === "true";
}

function formatPreview(text) {
  return text.replace(/\s+/g, " ");
}

export function computeActualOverlap(prevText, currText) {
  if (typeof prevText !== "string" || typeof currText !== "string" || !prevText || !currText) {
    return { overlapLength: 0, prevTail: "", currHead: "" };
  }

  const maxCheck = Math.min(prevText.length, currText.length);
  let overlapLength = 0;

  for (let len = maxCheck; len > 0; len--) {
    if (prevText.endsWith(currText.slice(0, len))) {
      overlapLength = len;
      break;
    }
  }

  return {
    overlapLength,
    prevTail: prevText.slice(-200),
    currHead: currText.slice(0, 200),
  };
}

export function createChunkInspector({ env = process.env, logger = console } = {}) {
  const enabled = isInspectorEnabled(env);
  const fullTextEnabled = isFullTextEnabled(env);

  function timestamp() {
    return new Date().toISOString();
  }

  return {
    isEnabled() {
      return enabled;
    },

    logExtractionSuccess({ documentId, fileName, extractedChars, numPages }) {
      if (!enabled) return;
      logger.log("");
      logger.log(`[${timestamp()}] [doc:${documentId}] PDF EXTRACTION SUCCESS`);
      logger.log(`Filename: ${fileName}`);
      logger.log(`Extracted characters: ${extractedChars}`);
      if (numPages !== undefined) {
        logger.log(`Pages: ${numPages}`);
      }
    },

    logChunks({ documentId, chunks }) {
      if (!enabled) return;
      const total = chunks.length;

      for (let i = 0; i < total; i++) {
        const chunk = chunks[i];
        const text = chunk.text || "";
        const first200 = formatPreview(text.slice(0, 200));
        const last200 = formatPreview(text.slice(-200));

        logger.log("");
        logger.log(`[${timestamp()}] [doc:${documentId}] CHUNK ${i + 1}/${total}`);
        logger.log(`Characters: ${text.length}`);
        logger.log(`First 200: ${first200}${text.length > 200 ? "..." : ""}`);
        logger.log(`Last 200: ${text.length > 200 ? "..." : ""}${last200}`);

        if (fullTextEnabled) {
          logger.log(`Full text:\n${text}`);
        }

        if (i > 0) {
          const prevText = chunks[i - 1].text || "";
          const { overlapLength, prevTail, currHead } = computeActualOverlap(prevText, text);
          logger.log("");
          logger.log(`[${timestamp()}] [doc:${documentId}] OVERLAP CHECK`);
          logger.log(`Chunk ${i} -> Chunk ${i + 1}`);
          logger.log(`End of previous chunk: ${formatPreview(prevTail)}`);
          logger.log(`Start of current chunk: ${formatPreview(currHead)}`);
          logger.log(`Actual overlap: ${overlapLength} characters`);
        }
      }
    },

    logEmbeddingStatus({ documentId, chunkNumber, status, dimension, errorMessage }) {
      if (!enabled) return;
      if (status === "pending") {
        logger.log(`[${timestamp()}] [doc:${documentId}] EMBEDDING Chunk ${chunkNumber}: PENDING`);
      } else if (status === "generated") {
        logger.log(
          `[${timestamp()}] [doc:${documentId}] EMBEDDING Chunk ${chunkNumber}: SUCCESS (${dimension} dimensions)`
        );
      } else if (status === "failed") {
        logger.log(
          `[${timestamp()}] [doc:${documentId}] EMBEDDING Chunk ${chunkNumber}: FAILED (${errorMessage || "Unknown error"})`
        );
      }
    },

    logPineconeVerification({ documentId, chunkIds, fetchedIds }) {
      if (!enabled) return;
      const fetchedSet = new Set(fetchedIds || []);
      logger.log("");
      logger.log(`[${timestamp()}] [doc:${documentId}] PINECONE`);
      for (let i = 0; i < chunkIds.length; i++) {
        const id = chunkIds[i];
        const verified = fetchedSet.has(id);
        logger.log(
          `[${timestamp()}] [doc:${documentId}] Chunk ${i + 1} (${id}): ${verified ? "STORED AND VERIFIED" : "NOT VERIFIED"}`
        );
      }
    },
  };
}
