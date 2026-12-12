import test from "node:test";
import assert from "node:assert/strict";
import { computeActualOverlap, createChunkInspector } from "../src/services/chunkInspector.js";

test("computeActualOverlap finds exact suffix-prefix overlap", () => {
  const result = computeActualOverlap("Hello world overlap", "overlap is here");
  assert.equal(result.overlapLength, 7);
});

test("computeActualOverlap returns 0 when there is no overlap", () => {
  const result = computeActualOverlap("First chunk", "Second chunk");
  assert.equal(result.overlapLength, 0);
});

test("chunkInspector is disabled in production even when DEBUG_CHUNKS is true", () => {
  const logs = [];
  const inspector = createChunkInspector({
    env: { NODE_ENV: "production", DEBUG_CHUNKS: "true", DEBUG_FULL_CHUNK_TEXT: "true" },
    logger: { log: (msg) => logs.push(msg) },
  });

  assert.equal(inspector.isEnabled(), false);
  inspector.logExtractionSuccess({ documentId: "doc1", fileName: "test.pdf", extractedChars: 100 });
  inspector.logChunks({ documentId: "doc1", chunks: [{ index: 0, text: "secret text" }] });
  assert.equal(logs.length, 0);
});

test("chunkInspector logs chunk details, overlap, embedding, and Pinecone status in development", () => {
  const logs = [];
  const inspector = createChunkInspector({
    env: { NODE_ENV: "development", DEBUG_CHUNKS: "true", DEBUG_FULL_CHUNK_TEXT: "false" },
    logger: { log: (msg) => logs.push(msg) },
  });

  assert.equal(inspector.isEnabled(), true);
  inspector.logExtractionSuccess({ documentId: "doc123", fileName: "syllabus.pdf", extractedChars: 500, numPages: 2 });
  inspector.logChunks({
    documentId: "doc123",
    chunks: [
      { index: 0, text: "First chunk ending with OVERLAP" },
      { index: 1, text: "OVERLAP starting second chunk" },
    ],
  });
  inspector.logEmbeddingStatus({ documentId: "doc123", chunkNumber: 1, status: "generated", dimension: 1024 });
  inspector.logPineconeVerification({ documentId: "doc123", chunkIds: ["doc123_0"], fetchedIds: ["doc123_0"] });

  const output = logs.join("\n");
  assert.match(output, /\[doc:doc123\] PDF EXTRACTION SUCCESS/);
  assert.match(output, /\[doc:doc123\] CHUNK 1\/2/);
  assert.match(output, /\[doc:doc123\] OVERLAP CHECK/);
  assert.match(output, /Actual overlap: 7 characters/);
  assert.match(output, /EMBEDDING Chunk 1: SUCCESS \(1024 dimensions\)/);
  assert.match(output, /Chunk 1 \(doc123_0\): STORED AND VERIFIED/);
  assert.doesNotMatch(output, /Full text:/);
});

test("chunkInspector logs full chunk text only when DEBUG_FULL_CHUNK_TEXT is true", () => {
  const logs = [];
  const inspector = createChunkInspector({
    env: { NODE_ENV: "development", DEBUG_CHUNKS: "true", DEBUG_FULL_CHUNK_TEXT: "true" },
    logger: { log: (msg) => logs.push(msg) },
  });

  inspector.logChunks({
    documentId: "doc123",
    chunks: [{ index: 0, text: "Complete chunk body" }],
  });

  const output = logs.join("\n");
  assert.match(output, /Full text:\nComplete chunk body/);
});
