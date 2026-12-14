import { Pinecone } from "@pinecone-database/pinecone";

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
  const deletePollIntervalMs = config.pineconeDeletePollIntervalMs ?? 300;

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

    async deleteByNamespace(namespace) {
      if (typeof namespace !== "string" || !/^[a-f\d]{24}$/i.test(namespace)) {
        throw new Error("Deletion requires a valid document namespace.");
      }

      const readNamespaceCount = async () => {
        const stats = await index.describeIndexStats();
        if (!stats || !stats.namespaces || typeof stats.namespaces !== "object") {
          throw new Error("Pinecone did not return namespace statistics.");
        }
        const namespaceStats = stats.namespaces[namespace];
        if (!namespaceStats) return 0;
        if (typeof namespaceStats.vectorCount !== "number") {
          throw new Error("Pinecone namespace statistics did not include a document count.");
        }
        return namespaceStats.vectorCount;
      };

      try {
        if (await readNamespaceCount() === 0) {
          return { deletedNamespace: namespace, alreadyEmpty: true };
        }

        let deleteResult;
        try {
          deleteResult = await getDocumentsClient(namespace).delete({ deleteAll: true });
        } catch (error) {
          const status = error?.status ?? error?.statusCode ?? error?.cause?.status ?? error?.cause?.response?.status;
          if (status !== 404 && error?.name !== "PineconeNotFoundError" && error?.name !== "NotFoundError") {
            throw error;
          }

          // A 404 is only idempotent when a fresh index stats read proves that
          // this namespace has no remaining records. Other 404s must fail closed.
          if (await readNamespaceCount() === 0) {
            return { deletedNamespace: namespace, alreadyEmpty: true };
          }
          throw error;
        }

        const deadline = Date.now() + deleteWaitTimeoutMs;
        while (true) {
          if (await readNamespaceCount() === 0) {
            return {
              deletedNamespace: namespace,
              ...(typeof deleteResult?.matchedRecords === "number"
                ? { matchedRecords: deleteResult.matchedRecords }
                : {}),
            };
          }
          if (Date.now() >= deadline) {
            const error = new Error("Pinecone accepted document deletion but records remain visible.");
            error.code = "PINECONE_DELETE_PENDING";
            throw error;
          }
          await new Promise((resolve) => setTimeout(resolve, deletePollIntervalMs));
        }
      } catch (error) {
        const wrapped = new Error(`Failed to delete Pinecone documents (${error?.code || error?.name || "PINECONE_ERROR"}).`);
        wrapped.code = error?.code || "PINECONE_DELETE_FAILED";
        throw wrapped;
      }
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
