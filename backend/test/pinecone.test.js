import test from "node:test";
import assert from "node:assert/strict";
import { createPineconeService } from "../src/services/pineconeService.js";

test("throws error when API key is missing", () => {
  assert.throws(
    () => createPineconeService({}),
    /PINECONE_API_KEY is required/,
  );
});

test("throws error when index name is missing", () => {
  assert.throws(
    () => createPineconeService({ pineconeApiKey: "test-key" }),
    /PINECONE_INDEX_NAME is required/,
  );
});

test("creates service with valid configuration", () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  assert.ok(service);
  assert.equal(service.getVectorField(), "chunk_vector");
  assert.equal(service.getExpectedDimension(), 1024);
});

test("creates service with host when provided", () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
    pineconeHost: "https://test-index.svc.pinecone.io",
  });

  assert.ok(service);
});

test("upsertChunks throws for empty array", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.upsertChunks([]),
    /Chunks must be a non-empty array/,
  );
});

test("upsertChunks throws for non-array", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.upsertChunks("not an array"),
    /Chunks must be a non-empty array/,
  );
});

test("upsertChunks throws for chunk without id", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.upsertChunks([{ vector: new Array(1024).fill(0) }]),
    /Each chunk must have an id/,
  );
});

test("upsertChunks throws for chunk without vector", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.upsertChunks([{ id: "test-id" }]),
    /Each chunk must have a vector/,
  );
});

test("upsertChunks throws for incorrect vector dimension", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.upsertChunks([{ id: "test-id", vector: new Array(100).fill(0) }]),
    /Vector must be an array of length 1024/,
  );
});

test("searchChunks throws for incorrect query vector dimension", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.searchChunks(new Array(100).fill(0), { namespace: "64b000000000000000000001" }),
    /Query vector must be an array of length 1024/,
  );
});

test("searchChunks requires a valid explicit document namespace", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(service.searchChunks(new Array(1024).fill(0)), /valid document namespace/);
  await assert.rejects(
    service.searchChunks(new Array(1024).fill(0), { namespace: "" }),
    /valid document namespace/,
  );
  await assert.rejects(
    service.searchChunks(new Array(1024).fill(0), { namespace: "default" }),
    /valid document namespace/,
  );
});

test("searchChunks calls the Documents API with chunk text and citation fields", async () => {
  let call;
  const client = {
    index() {
      return {
        namespace(namespace) {
          return {
            documents: {
              async search(options) {
                call = { namespace, options };
                return { matches: [] };
              },
            },
          };
        },
      };
    },
  };
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  }, client);
  const vector = new Array(1024).fill(0.25);

  await service.searchChunks(vector, { namespace: "64b000000000000000000001", topK: 3 });

  assert.equal(call.namespace, "64b000000000000000000001");
  assert.deepEqual(call.options, {
    topK: 3,
    scoreBy: [{ type: "dense_vector", field: "chunk_vector", values: vector }],
    includeFields: ["text", "documentId", "fileName", "chunkIndex"],
  });
});

test("deleteDocumentVectors throws for missing document ID", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.deleteDocumentVectors(),
    /Document ID is required/,
  );
});

test("deleteChunkIds throws for empty array", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.deleteChunkIds([]),
    /Chunk IDs must be a non-empty array/,
  );
});

test("deleteChunkIds throws for non-array", async () => {
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "test-index",
  });

  await assert.rejects(
    service.deleteChunkIds("not an array"),
    /Chunk IDs must be a non-empty array/,
  );
});

function createDeleteService({ listedIds, onDelete, onFetch, timeout = 30, interval = 1 }) {
  const calls = [];
  const client = {
    index(indexName) {
      assert.equal(indexName, "syllabusgpt");
      return {
        namespace(namespace) {
          return {
            documents: {
              async list(options) {
                calls.push({ operation: "list", namespace, options });
                return { documents: listedIds.map((_id) => ({ _id })), pagination: undefined };
              },
              async delete(options) {
                calls.push({ operation: "delete", namespace, options });
                return onDelete?.(options);
              },
              async fetch(options) {
                calls.push({ operation: "fetch", namespace, options });
                return onFetch ? onFetch(options) : { documents: {} };
              },
            },
          };
        },
      };
    },
  };
  return {
    calls,
    service: createPineconeService({
      pineconeApiKey: "test-key",
      pineconeIndexName: "syllabusgpt",
      pineconeDeleteWaitTimeoutMs: timeout,
      pineconeDeletePollIntervalMs: interval,
    }, client),
  };
}

test("deletes and verifies one actual chunk ID using the Documents API", async () => {
  const documentId = "64b000000000000000000010";
  const id = `${documentId}_1`;
  const { calls, service } = createDeleteService({ listedIds: [id] });
  const result = await service.deleteDocumentChunks(documentId, documentId);

  assert.deepEqual(calls.filter((call) => call.operation === "delete")[0].options, { ids: [id] });
  assert.deepEqual(calls.filter((call) => call.operation === "fetch")[0].options, { ids: [id] });
  assert.deepEqual(result.verifiedIds, [id]);
});

test("deletes matching chunk IDs and preserves unrelated namespace records", async () => {
  const documentId = "64b000000000000000000010";
  const ids = [`${documentId}_1`, `${documentId}_2`, `${documentId}_3`];
  const { calls, service } = createDeleteService({ listedIds: [...ids, "another-document_1", documentId] });
  const result = await service.deleteDocumentChunks(documentId, documentId);

  assert.deepEqual(calls.find((call) => call.operation === "delete").options, { ids });
  assert.deepEqual(result.submittedIds, ids);
  assert.equal(result.verifiedIds.length, 3);
});

test("reuses a complete persisted ID list without repeating Pinecone listing", async () => {
  const documentId = "64b000000000000000000010";
  const ids = [`${documentId}_1`, `${documentId}_2`];
  const { calls, service } = createDeleteService({ listedIds: [] });
  const result = await service.deleteDocumentChunks(documentId, documentId, { knownChunkIds: ids });
  assert.equal(calls.some((call) => call.operation === "list"), false);
  assert.deepEqual(calls.find((call) => call.operation === "delete").options, { ids });
  assert.equal(result.discoverySource, "mongodb");
});

test("falls back to prefix listing when persisted chunk IDs are incomplete", async () => {
  const documentId = "64b000000000000000000010";
  const ids = [`${documentId}_1`, `${documentId}_2`];
  const { calls, service } = createDeleteService({ listedIds: ids });
  const result = await service.deleteDocumentChunks(documentId, documentId, { knownChunkIds: [`${documentId}_1`, "bad-id"] });
  assert.equal(calls.some((call) => call.operation === "list"), true);
  assert.deepEqual(calls.find((call) => call.operation === "delete").options, { ids });
  assert.equal(result.discoverySource, "pinecone_prefix_list");
});

test("splits delete requests at the Documents API 1,000-ID limit", async () => {
  const documentId = "64b000000000000000000010";
  const ids = Array.from({ length: 1001 }, (_, index) => `${documentId}_${index + 1}`);
  const { calls, service } = createDeleteService({ listedIds: ids });
  await service.deleteDocumentChunks(documentId);
  const deleteCalls = calls.filter((call) => call.operation === "delete");
  assert.deepEqual(deleteCalls.map((call) => call.options.ids.length), [1000, 1]);
});

test("batches exact-ID verification requests at the Documents API fetch limit", async () => {
  const documentId = "64b000000000000000000010";
  const ids = Array.from({ length: 10001 }, (_, index) => `${documentId}_${index + 1}`);
  const { calls, service } = createDeleteService({ listedIds: ids });
  await service.deleteDocumentChunks(documentId, documentId, { knownChunkIds: ids });
  const fetchCalls = calls.filter((call) => call.operation === "fetch");
  assert.deepEqual(fetchCalls.map((call) => call.options.ids.length), [10000, 1]);
});

test("does not send the MongoDB ObjectId as a Pinecone chunk ID or delete an unrelated namespace", async () => {
  const { calls, service } = createDeleteService({ listedIds: [] });
  await assert.rejects(service.deleteDocumentChunks("64b000000000000000000010", "64b000000000000000000011"), /authorized namespace/);
  assert.equal(calls.length, 0);
});

test("treats an empty document prefix as already clean without deleting the namespace", async () => {
  const { calls, service } = createDeleteService({ listedIds: ["unrelated_1"] });
  const result = await service.deleteDocumentChunks("64b000000000000000000010");
  assert.equal(result.alreadyEmpty, true);
  assert.equal(calls.some((call) => call.operation === "delete"), false);
});

test("retains cleanup failure on a temporary Pinecone delete error", async () => {
  const unavailable = new Error("temporarily unavailable");
  unavailable.status = 503;
  const { service } = createDeleteService({ listedIds: ["64b000000000000000000010_1"], onDelete() { throw unavailable; } });
  await assert.rejects(service.deleteDocumentChunks("64b000000000000000000010"), (error) => error.code === "PINECONE_DELETE_FAILED" && error.status === 503);
});

test("waits for an accepted deletion to become absent before confirming it", async () => {
  let fetchCount = 0;
  const id = "64b000000000000000000010_1";
  const { calls, service } = createDeleteService({
    listedIds: [id],
    onFetch() {
      fetchCount++;
      return { documents: fetchCount < 3 ? { [id]: { _id: id } } : {} };
    },
  });
  const result = await service.deleteDocumentChunks("64b000000000000000000010");
  assert.equal(fetchCount, 3);
  assert.deepEqual(result.verifiedIds, [id]);
  assert.equal(calls.filter((call) => call.operation === "delete").length, 1);
});

test("distinguishes fetch API failure from confirmed absence", async () => {
  const unavailable = new Error("fetch unavailable");
  unavailable.status = 503;
  const { service } = createDeleteService({ listedIds: ["64b000000000000000000010_1"], onFetch() { throw unavailable; }, timeout: 4, interval: 1 });
  await assert.rejects(service.deleteDocumentChunks("64b000000000000000000010"), (error) => error.code === "PINECONE_DELETE_VERIFY_FAILED" && error.status === 503);
});
