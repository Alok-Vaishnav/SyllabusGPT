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

test("deletes all Documents API records in only the requested namespace", async () => {
  const calls = [];
  let statsCalls = 0;
  const client = {
    index(indexName) {
      assert.equal(indexName, "syllabusgpt");
      return {
        async describeIndexStats() {
          statsCalls++;
          return {
            totalVectorCount: statsCalls === 1 ? 1 : 0,
            namespaces: statsCalls === 1
              ? { "64b000000000000000000010": { vectorCount: 1 } }
              : {},
          };
        },
        namespace(namespace) {
          return {
            documents: {
              async delete(options) { calls.push({ namespace, options }); },
            },
          };
        },
      };
    },
  };
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "syllabusgpt",
  }, client);

  const result = await service.deleteByNamespace("64b000000000000000000010");

  assert.deepEqual(result, { deletedNamespace: "64b000000000000000000010" });
  assert.deepEqual(calls, [{
    namespace: "64b000000000000000000010",
    options: { deleteAll: true },
  }]);
});

test("treats a confirmed empty namespace as already cleaned without a delete request", async () => {
  let deleteCalls = 0;
  const client = {
    index() {
      return {
        async describeIndexStats() { return { namespaces: {} }; },
        namespace() {
          return { documents: { async delete() { deleteCalls++; } } };
        },
      };
    },
  };
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "syllabusgpt",
  }, client);

  const result = await service.deleteByNamespace("64b000000000000000000010");

  assert.deepEqual(result, {
    deletedNamespace: "64b000000000000000000010",
    alreadyEmpty: true,
  });
  assert.equal(deleteCalls, 0);
});

test("does not treat a Pinecone 404 as success while namespace records remain", async () => {
  const client = {
    index() {
      return {
        async describeIndexStats() {
          return { namespaces: { "64b000000000000000000010": { vectorCount: 2 } } };
        },
        namespace() {
          return {
            documents: {
              async delete() {
                const error = new Error("missing route");
                error.name = "PineconeNotFoundError";
                throw error;
              },
            },
          };
        },
      };
    },
  };
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "syllabusgpt",
  }, client);

  await assert.rejects(
    service.deleteByNamespace("64b000000000000000000010"),
    /Failed to delete Pinecone documents/,
  );
});

test("treats a 404 as idempotent only when a fresh stats check proves the namespace empty", async () => {
  let statsCalls = 0;
  const client = {
    index() {
      return {
        async describeIndexStats() {
          statsCalls++;
          return statsCalls === 1
            ? { namespaces: { "64b000000000000000000010": { vectorCount: 1 } } }
            : { namespaces: {} };
        },
        namespace() {
          return {
            documents: {
              async delete() {
                const error = new Error("namespace disappeared during retry");
                error.name = "PineconeNotFoundError";
                throw error;
              },
            },
          };
        },
      };
    },
  };
  const service = createPineconeService({
    pineconeApiKey: "test-key",
    pineconeIndexName: "syllabusgpt",
  }, client);

  const result = await service.deleteByNamespace("64b000000000000000000010");

  assert.deepEqual(result, {
    deletedNamespace: "64b000000000000000000010",
    alreadyEmpty: true,
  });
});
