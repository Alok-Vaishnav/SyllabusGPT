import test from "node:test";
import assert from "node:assert/strict";
import { createRetrievalService, normalizeDocumentIds, normalizeRetrievalQuery } from "../src/services/retrievalService.js";

const userA = "user_clerk_a";
const userB = "user_clerk_b";
const docA1 = "64b000000000000000000001";
const docA2 = "64b000000000000000000002";
const docB = "64b000000000000000000003";

function makeDocument(_id, clerkId, overrides = {}) {
  return {
    _id,
    clerkId,
    fileName: `${_id}.pdf`,
    mimeType: "application/pdf",
    status: "uploaded",
    lifecycleStatus: "ready",
    deletionStatus: "active",
    ...overrides,
  };
}

function createModel(documents) {
  const filters = [];
  return {
    filters,
    find(filter) {
      filters.push(filter);
      return {
        select() { return this; },
        async lean() {
          return documents.filter((document) => document.clerkId === filter.clerkId
            && document.status === filter.status
            && document.mimeType === filter.mimeType
            && (
              document.lifecycleStatus === "ready"
              || (document.lifecycleStatus === undefined && filter.$or[1].lifecycleStatus.$exists === false)
            )
            && document.deletionStatus !== "pending"
            && (!filter._id || filter._id.$in.includes(String(document._id))));
        },
      };
    },
  };
}

function makeMatch(documentId, chunkIndex, score, text = `chunk ${chunkIndex}`) {
  return {
    _id: `${documentId}_${chunkIndex}`,
    _score: score,
    documentId,
    fileName: "pinecone-file-name.pdf",
    chunkIndex,
    text,
  };
}

test("normalizes retrieval questions and validates selected document IDs", () => {
  assert.equal(normalizeRetrievalQuery("  explain\nthis topic  "), "explain this topic");
  assert.deepEqual(normalizeDocumentIds([docA1.toUpperCase(), docA1]), [docA1]);
  assert.throws(() => normalizeRetrievalQuery("  \n "), /question is required/i);
  assert.throws(() => normalizeRetrievalQuery("x".repeat(4001)), /4000 characters/);
  assert.throws(() => normalizeDocumentIds(["not-an-id"]), /document IDs are invalid/i);
});

test("embeds a question to 1024 dimensions and merges/ranks authorized namespaces before top K", async () => {
  const model = createModel([
    makeDocument(docA1, userA),
    makeDocument(docA2, userA),
    makeDocument(docB, userB),
  ]);
  const namespaces = [];
  let embeddedText;
  let queryVectorLength;
  const service = createRetrievalService({
    DocumentModel: model,
    topK: 3,
    embeddingService: {
      async generateEmbedding(text) {
        embeddedText = text;
        return new Array(1024).fill(0.125);
      },
    },
    pinecone: {
      async searchChunks(vector, { namespace, topK }) {
        namespaces.push({ namespace, topK });
        queryVectorLength = vector.length;
        return {
          matches: namespace === docA1
            ? [makeMatch(docA1, 0, 0.6), makeMatch(docA1, 1, 0.99)]
            : [makeMatch(docA2, 0, 0.8), makeMatch(docA2, 1, 0.4)],
        };
      },
    },
  });

  const result = await service.retrieve({ query: "  What is this?  ", clerkId: userA });

  assert.equal(embeddedText, "What is this?");
  assert.equal(queryVectorLength, 1024);
  assert.deepEqual(namespaces, [{ namespace: docA1, topK: 3 }, { namespace: docA2, topK: 3 }]);
  assert.deepEqual(result.chunks.map((chunk) => chunk.score), [0.99, 0.8, 0.6]);
  assert.equal(result.totalResults, 3);
  assert.equal(result.chunks[0].documentId, docA1);
  assert.equal(result.chunks[0].fileName, `${docA1}.pdf`);
  assert.equal(result.chunks[0].text, "chunk 1");
  assert.ok(model.filters.every((filter) => filter.clerkId === userA));
  assert.ok(namespaces.every(({ namespace }) => namespace !== docB));
});

test("selected document IDs are narrowed through Mongo ownership before namespace search", async () => {
  const model = createModel([makeDocument(docA1, userA), makeDocument(docB, userB)]);
  const namespaces = [];
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks(_vector, { namespace }) { namespaces.push(namespace); return { matches: [] }; } },
  });

  await service.retrieve({ query: "query", clerkId: userA, documentIds: [docA1] });

  assert.deepEqual(model.filters[0]._id.$in, [docA1]);
  assert.deepEqual(namespaces, [docA1]);
});

test("retrieval excludes processing documents but keeps legacy documents without lifecycle status", async () => {
  const legacyDocumentId = "64b000000000000000000004";
  const model = createModel([
    makeDocument(docA1, userA, { lifecycleStatus: "processing" }),
    makeDocument(docA2, userA),
    makeDocument(legacyDocumentId, userA, { lifecycleStatus: undefined }),
  ]);
  const namespaces = [];
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks(_vector, { namespace }) { namespaces.push(namespace); return { matches: [] }; } },
  });

  await service.retrieve({ query: "question", clerkId: userA });

  assert.deepEqual(namespaces, [docA2, legacyDocumentId]);
  assert.deepEqual(model.filters[0].$or, [
    { lifecycleStatus: "ready" },
    { lifecycleStatus: { $exists: false } },
  ]);
});

test("does not search Pinecone or embed when no eligible owned documents exist", async () => {
  const model = createModel([
    makeDocument(docB, userB),
    makeDocument(docA1, userA, { deletionStatus: "pending" }),
    makeDocument(docA2, userA, { status: "failed" }),
  ]);
  let embedCalls = 0;
  let pineconeCalls = 0;
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { embedCalls++; return new Array(1024).fill(0); } },
    pinecone: { async searchChunks() { pineconeCalls++; return { matches: [] }; } },
  });

  const result = await service.retrieve({ query: "query", clerkId: userA });

  assert.deepEqual(result.chunks, []);
  assert.equal(embedCalls, 0);
  assert.equal(pineconeCalls, 0);
  assert.equal(model.filters[0].deletionStatus.$ne, "pending");
});

test("searches active owned PDFs but never a pending-deletion namespace", async () => {
  const model = createModel([
    makeDocument(docA1, userA),
    makeDocument(docA2, userA, { deletionStatus: "pending" }),
  ]);
  const namespaces = [];
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks(_vector, { namespace }) { namespaces.push(namespace); return { matches: [] }; } },
  });

  await service.retrieve({ query: "question", clerkId: userA });

  assert.deepEqual(namespaces, [docA1]);
});

test("returns empty result for users without documents even when retrieval providers are absent", async () => {
  const service = createRetrievalService({ DocumentModel: createModel([]) });

  assert.deepEqual(await service.retrieve({ query: "question", clerkId: userA }), {
    query: "question",
    chunks: [],
    totalResults: 0,
  });
});

test("rejects foreign or pending selected IDs without searching any namespace", async () => {
  const model = createModel([makeDocument(docA1, userA), makeDocument(docB, userB)]);
  let pineconeCalls = 0;
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks() { pineconeCalls++; return { matches: [] }; } },
  });

  await assert.rejects(
    service.retrieve({ query: "query", clerkId: userA, documentIds: [docB] }),
    (error) => error.status === 404 && /unavailable/i.test(error.message),
  );
  assert.equal(pineconeCalls, 0);
});

test("drops malformed, mismatched, and duplicate chunks from a namespace search", async () => {
  const model = createModel([makeDocument(docA1, userA)]);
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: {
      async searchChunks() {
        return { matches: [
          makeMatch(docB, 1, 1, "foreign chunk"),
          makeMatch(docA1, 2, 0.8, "authorized chunk"),
          makeMatch(docA1, 2, 0.7, "duplicate"),
          { ...makeMatch(docA1, 3, 0.6), text: " " },
        ] };
      },
    },
  });

  const result = await service.retrieve({ query: "query", clerkId: userA });

  assert.equal(result.totalResults, 1);
  assert.equal(result.chunks[0].text, "authorized chunk");
});

test("returns clear no-results response data", async () => {
  const model = createModel([makeDocument(docA1, userA)]);
  const service = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks() { return { matches: [] }; } },
  });

  assert.deepEqual(await service.retrieve({ query: "question", clerkId: userA }), {
    query: "question",
    chunks: [],
    totalResults: 0,
  });
});

test("converts embedding and Pinecone failures to safe service errors", async () => {
  const model = createModel([makeDocument(docA1, userA)]);
  const failingEmbedding = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { throw new Error("provider detail"); } },
    pinecone: { async searchChunks() { assert.fail("Pinecone must not be called"); } },
  });
  await assert.rejects(failingEmbedding.retrieve({ query: "question", clerkId: userA }), (error) => error.code === "EMBEDDING_UNAVAILABLE");

  const failingPinecone = createRetrievalService({
    DocumentModel: model,
    embeddingService: { async generateEmbedding() { return new Array(1024).fill(0); } },
    pinecone: { async searchChunks() { throw new Error("provider detail"); } },
  });
  await assert.rejects(failingPinecone.retrieve({ query: "question", clerkId: userA }), (error) => error.code === "PINECONE_UNAVAILABLE");
});
