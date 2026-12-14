import { Pinecone } from "@pinecone-database/pinecone";

const DOCUMENT_DELETE_BATCH_SIZE = 1_000;
const DOCUMENT_FETCH_BATCH_SIZE = 10_000;
const DOCUMENT_LIST_PAGE_SIZE = 100;

export function createPineconeService(config, clientOverride) {
  const {
    pineconeApiKey,
    pineconeIndexName,
    pineconeHost,
  } = config;

  if (!pineconeApiKey) {
    throw new Error("PINECONE_API_KEY is required.");
  }

  if (!pineconeIndexName) {
    throw new Error("PINECONE_INDEX_NAME is required.");
  }

  const pinecone = clientOverride ?? new Pinecone({ apiKey: pineconeApiKey });

  const index = pineconeHost
    ? pinecone.index(pineconeIndexName, pineconeHost)
    : pinecone.index(pineconeIndexName);

  const vectorField = "chunk_vector";
  const expectedDimension = config.geminiEmbeddingDimensions || 1024;
  const deleteWaitTimeoutMs = config.pineconeDeleteWaitTimeoutMs ?? 30_000;
  const minDeletePollIntervalMs = config.pineconeDeletePollIntervalMs ?? 200;
  const maxDeletePollIntervalMs = config.pineconeDeleteMaxPollIntervalMs ?? 2_000;

  function getDocumentsClient(namespace = "") {
    return (namespace ? index.namespace(namespace) : index).documents;
  }

  return {
    async verifyConnection() {
      try {
        const description = await index.describeIndexStats();
        const dimension = description.dimension;
        const metric = description.metric;

        console.log("Pinecone Connection Started");
        console.log("Pinecone API: Connected");
        console.log("Index Name:", pineconeIndexName);
        console.log("Vector Field:", vectorField);
        console.log("Dimension:", dimension || "N/A");
        console.log("Metric:", metric || "N/A");
        console.log("Connection Status: Successful");

        return {
          connected: true,
          indexName: pineconeIndexName,
          vectorField,
          dimension,
          metric,
        };
      } catch (error) {
        console.error("Pinecone Connection Failed:", error.message);
        throw new Error(`Pinecone connection failed: ${error.message}`);
      }
    },

    async getIndexStats(namespace = "") {
      try {
        const stats = await index.describeIndexStats();
        const namespaceStats = namespace && stats.namespaces?.[namespace]
          ? stats.namespaces[namespace]
          : null;

        return {
          totalVectorCount: stats.totalVectorCount || 0,
          dimension: stats.dimension,
          metric: stats.metric,
          namespaces: stats.namespaces || {},
          namespaceVectorCount: namespaceStats?.vectorCount || 0,
        };
      } catch (error) {
        throw new Error(`Failed to get index stats: ${error.message}`);
      }
    },

    async upsertChunks(chunks, namespace = "") {
      if (!Array.isArray(chunks) || chunks.length === 0) {
        throw new Error("Chunks must be a non-empty array.");
      }

      const documents = chunks.map((chunk) => {
        if (!chunk.id) {
          throw new Error("Each chunk must have an id.");
        }
        if (!chunk.vector) {
          throw new Error("Each chunk must have a vector.");
        }
        if (!Array.isArray(chunk.vector) || chunk.vector.length !== expectedDimension) {
          throw new Error(
            `Vector must be an array of length ${expectedDimension}, got ${chunk.vector?.length}`,
          );
        }

        const document = {
          _id: chunk.id,
          [vectorField]: chunk.vector,
        };

        if (chunk.metadata) {
          for (const [key, value] of Object.entries(chunk.metadata)) {
            if (value !== undefined) {
              document[key] = value;
            }
          }
        }

        return document;
      });

      try {
        const result = await getDocumentsClient(namespace).upsert({ documents });
        return {
          upsertedCount: typeof result?.upsertedCount === "number" ? result.upsertedCount : 0,
          rawResponse: result,
        };
      } catch (error) {
        throw new Error(`Failed to upsert chunks: ${error.message}`);
      }
    },

    async verifyDocumentsStored(ids, namespace = "", options = {}) {
      if (!Array.isArray(ids) || ids.length === 0) {
        throw new Error("Document IDs must be a non-empty array.");
      }

      const maxAttempts = options.maxAttempts ?? 5;
      const initialDelayMs = options.initialDelayMs ?? 500;
      let lastError = null;
      let fetchedIds = [];

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const delayMs = initialDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));

        try {
          const fetched = await getDocumentsClient(namespace).fetch({ ids });
          const docsMap = fetched?.documents || {};
          fetchedIds = Object.keys(docsMap);
          const missingIds = ids.filter((id) => !Object.prototype.hasOwnProperty.call(docsMap, id));

          if (missingIds.length === 0) {
            return {
              verified: true,
              fetchedIds,
              missingIds: [],
              attempts: attempt,
            };
          }
          lastError = new Error(`Missing ${missingIds.length} document(s) in fetch response: ${missingIds.join(", ")}`);
        } catch (error) {
          lastError = error;
        }
      }

      return {
        verified: false,
        fetchedIds,
        missingIds: ids.filter((id) => !fetchedIds.includes(id)),
        attempts: maxAttempts,
        error: lastError?.message || "Document verification timed out.",
      };
    },

    async fetchDocuments(ids, namespace = "") {
      if (!Array.isArray(ids) || ids.length === 0) {
        throw new Error("Document IDs must be a non-empty array.");
      }

      try {
        return await getDocumentsClient(namespace).fetch({ ids });
      } catch (error) {
        throw new Error(`Failed to fetch documents: ${error.message}`);
      }
    },

    async deleteDocumentChunks(documentId, namespace = documentId, { knownChunkIds } = {}) {
      if (typeof documentId !== "string" || !/^[a-f\d]{24}$/i.test(documentId)) {
        throw new Error("Deletion requires a valid MongoDB document ID.");
      }
      if (typeof namespace !== "string" || !/^[a-f\d]{24}$/i.test(namespace) || namespace !== documentId) {
        throw new Error("Deletion requires the document's authorized namespace.");
      }

      const client = getDocumentsClient(namespace);
      const idPrefix = `${documentId}_`;
      const validChunkId = new RegExp(`^${documentId}_\\d+$`, "i");
      const discoveryStartedAt = Date.now();
      const hasCompletePersistedIds = Array.isArray(knownChunkIds)
        && knownChunkIds.length > 0
        && new Set(knownChunkIds).size === knownChunkIds.length
        && knownChunkIds.every((id) => typeof id === "string" && validChunkId.test(id));
      let chunkIds = hasCompletePersistedIds ? [...knownChunkIds] : [];
      const discoverySource = hasCompletePersistedIds ? "mongodb" : "pinecone_prefix_list";
      if (!hasCompletePersistedIds) {
        let paginationToken;
        const seenTokens = new Set();
        try {
          do {
            const page = await client.list({
              prefix: idPrefix,
              limit: DOCUMENT_LIST_PAGE_SIZE,
              ...(paginationToken ? { paginationToken } : {}),
            });
            for (const record of page?.documents || []) {
              const id = record?._id;
              if (typeof id === "string" && validChunkId.test(id)) chunkIds.push(id);
            }
            paginationToken = page?.pagination?.next;
            if (paginationToken && seenTokens.has(paginationToken)) {
              throw new Error("Pinecone document listing returned a repeated pagination token.");
            }
            if (paginationToken) seenTokens.add(paginationToken);
          } while (paginationToken);
        } catch (error) {
          const discoveryDurationMs = Date.now() - discoveryStartedAt;
          logPineconeDeleteFailure(error, { indexName: pineconeIndexName, namespace, idCount: chunkIds.length, operation: "documents.list" });
          console.info("Pinecone cleanup stage timing", { namespace, idDiscoveryMs: discoveryDurationMs, discoverySource });
          throw createPineconeDeleteError("PINECONE_LIST_FAILED", error);
        }
      }
      const idDiscoveryMs = Date.now() - discoveryStartedAt;
      const uniqueIds = [...new Set(chunkIds)];
      if (uniqueIds.length === 0) {
        const timings = { idDiscoveryMs, pineconeDeleteMs: 0, pineconeVerificationMs: 0, totalPineconeMs: Date.now() - discoveryStartedAt };
        console.info("Pinecone document cleanup verified", {
          operation: "documents.list",
          indexName: pineconeIndexName,
          namespace,
          idCount: 0,
          discoverySource,
          status: "already_empty",
          timings,
        });
        return { namespace, submittedIds: [], verifiedIds: [], alreadyEmpty: true, discoverySource, timings };
      }

      let deleteResultCount = 0;
      const deleteStartedAt = Date.now();
      const deleteBatches = chunkArray(uniqueIds, DOCUMENT_DELETE_BATCH_SIZE);
      try {
        for (const ids of deleteBatches) {
          console.info("Pinecone document cleanup started", {
            operation: "documents.delete",
            indexName: pineconeIndexName,
            namespace,
            batchIdCount: ids.length,
            batchNumber: deleteBatches.indexOf(ids) + 1,
            batchTotal: deleteBatches.length,
          });
          // Documents API accepts at most 1,000 IDs per delete request.
          const response = await client.delete({ ids });
          if (typeof response?.matchedRecords === "number") deleteResultCount += response.matchedRecords;
        }
      } catch (error) {
        const pineconeDeleteMs = Date.now() - deleteStartedAt;
        logPineconeDeleteFailure(error, { indexName: pineconeIndexName, namespace, idCount: uniqueIds.length, operation: "documents.delete" });
        console.info("Pinecone cleanup stage timing", { namespace, idDiscoveryMs, pineconeDeleteMs, pineconeVerificationMs: 0, discoverySource });
        throw createPineconeDeleteError("PINECONE_DELETE_FAILED", error);
      }
      const pineconeDeleteMs = Date.now() - deleteStartedAt;

      const verificationStartedAt = Date.now();
      const deadline = verificationStartedAt + deleteWaitTimeoutMs;
      let lastFetchError;
      let lastRemainingIds = uniqueIds;
      let verificationAttempts = 0;
      while (true) {
        verificationAttempts++;
        try {
          // The Documents API supports up to 10,000 explicit IDs per fetch.
          const batches = chunkArray(uniqueIds, DOCUMENT_FETCH_BATCH_SIZE);
          const remaining = [];
          for (const ids of batches) {
            const fetched = await client.fetch({ ids });
            const documents = fetched?.documents || {};
            remaining.push(...ids.filter((id) => Object.prototype.hasOwnProperty.call(documents, id)));
          }
          lastRemainingIds = remaining;
          lastFetchError = undefined;
          if (lastRemainingIds.length === 0) {
            const timings = {
              idDiscoveryMs,
              pineconeDeleteMs,
              pineconeVerificationMs: Date.now() - verificationStartedAt,
              totalPineconeMs: Date.now() - discoveryStartedAt,
            };
            console.info("Pinecone document cleanup verified", {
              operation: "documents.fetch",
              indexName: pineconeIndexName,
              namespace,
              idCount: uniqueIds.length,
              discoverySource,
              verificationAttempts,
              status: "confirmed_absent",
              timings,
            });
            return {
              namespace,
              submittedIds: uniqueIds,
              verifiedIds: uniqueIds,
              matchedRecords: deleteResultCount,
              discoverySource,
              timings,
            };
          }
        } catch (error) {
          lastFetchError = error;
          logPineconeDeleteFailure(error, { indexName: pineconeIndexName, namespace, idCount: uniqueIds.length, operation: "documents.fetch" });
          const status = getHttpStatus(error);
          if (status && ![408, 429, 500, 502, 503, 504].includes(status)) break;
        }
        if (Date.now() >= deadline) break;
        const pollDelayMs = Math.min(
          maxDeletePollIntervalMs,
          minDeletePollIntervalMs * (2 ** Math.max(0, verificationAttempts - 1)),
          deadline - Date.now(),
        );
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, pollDelayMs)));
      }

      const pineconeVerificationMs = Date.now() - verificationStartedAt;
      console.info("Pinecone cleanup stage timing", { namespace, idDiscoveryMs, pineconeDeleteMs, pineconeVerificationMs, discoverySource });
      if (lastFetchError) {
        throw createPineconeDeleteError("PINECONE_DELETE_VERIFY_FAILED", lastFetchError);
      }
      const pendingError = new Error("Pinecone accepted document deletion but some submitted IDs remain visible.");
      pendingError.code = "PINECONE_DELETE_PENDING";
      pendingError.remainingCount = lastRemainingIds.length;
      logPineconeDeleteFailure(pendingError, { indexName: pineconeIndexName, namespace, idCount: uniqueIds.length, operation: "documents.fetch" });
      throw pendingError;
    },

    async searchChunks(queryVector, options = {}) {
      const {
        topK = 10,
        namespace,
        filter = {},
      } = options;

      if (typeof namespace !== "string" || !/^[a-f\d]{24}$/i.test(namespace)) {
        throw new Error("Search requires a valid document namespace.");
      }

      if (!Array.isArray(queryVector) || queryVector.length !== expectedDimension) {
        throw new Error(
          `Query vector must be an array of length ${expectedDimension}, got ${queryVector?.length}`,
        );
      }

      try {
        const searchOptions = {
          topK,
          scoreBy: [
            {
              type: "dense_vector",
              field: vectorField,
              values: queryVector,
            },
          ],
          includeFields: ["text", "documentId", "fileName", "chunkIndex"],
        };

        if (filter && Object.keys(filter).length > 0) {
          searchOptions.filter = filter;
        }

        const results = await getDocumentsClient(namespace).search(searchOptions);

        return {
          matches: results.matches || [],
          namespace: results.namespace,
        };
      } catch (error) {
        throw new Error(`Failed to search chunks: ${error.message}`);
      }
    },

    async deleteDocumentVectors(documentId, namespace = "") {
      if (!documentId) {
        throw new Error("Document ID is required.");
      }

      try {
        await getDocumentsClient(namespace).delete({
          filter: { documentId: { $eq: String(documentId) } },
        });
        return { deletedDocumentId: documentId };
      } catch (error) {
        throw new Error(`Failed to delete document vectors: ${error.message}`);
      }
    },

    async deleteChunkIds(chunkIds, namespace = "") {
      if (!Array.isArray(chunkIds) || chunkIds.length === 0) {
        throw new Error("Chunk IDs must be a non-empty array.");
      }

      try {
        await getDocumentsClient(namespace).delete({
          ids: chunkIds,
        });
        return { deletedCount: chunkIds.length };
      } catch (error) {
        throw new Error(`Failed to delete chunk IDs: ${error.message}`);
      }
    },

    getVectorField() {
      return vectorField;
    },

    getExpectedDimension() {
      return expectedDimension;
    },
  };
}

function chunkArray(items, size) {
  const batches = [];
  for (let offset = 0; offset < items.length; offset += size) {
    batches.push(items.slice(offset, offset + size));
  }
  return batches;
}

function getHttpStatus(error) {
  const value = error?.status
    ?? error?.statusCode
    ?? error?.response?.status
    ?? error?.cause?.status
    ?? error?.cause?.response?.status;
  const status = Number(value);
  return Number.isInteger(status) ? status : undefined;
}

function sanitizePineconeResponse(error) {
  const response = error?.response?.data ?? error?.cause?.response?.data;
  const candidate = typeof response?.error === "string"
    ? response.error
    : typeof response?.message === "string"
      ? response.message
      : typeof error?.message === "string"
        ? error.message
        : "Pinecone request failed.";
  return candidate
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/(api[_ -]?key|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 300);
}

function logPineconeDeleteFailure(error, { indexName, namespace, idCount, operation }) {
  console.error("Pinecone Documents cleanup failed", {
    operation,
    indexName,
    namespace,
    submittedIdCount: idCount,
    httpStatus: getHttpStatus(error) ?? null,
    errorCode: typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(error.code)
      ? error.code
      : error?.name || "PINECONE_ERROR",
    response: sanitizePineconeResponse(error),
  });
}

function createPineconeDeleteError(code, cause) {
  const error = new Error(`Pinecone Documents cleanup failed (${code}).`);
  error.code = code;
  error.status = getHttpStatus(cause);
  error.cause = cause;
  return error;
}
