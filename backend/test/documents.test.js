import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createDocumentsRouter } from "../src/routes/documents.js";
import Document from "../src/models/Document.js";

const userOneId = "64b000000000000000000001";
const userTwoId = "64b000000000000000000002";
const documentId = "64b000000000000000000010";

function pathValue(object, path) {
  let value = object;
  for (const segment of path.split(".")) {
    if (!value || !Object.hasOwn(value, segment)) return { exists: false };
    value = value[segment];
  }
  return { exists: true, value };
}

function matchesQuery(document, query) {
  return Object.entries(query).every(([path, expected]) => {
    if (path === "$or") return expected.some((branch) => matchesQuery(document, branch));
    const actual = pathValue(document, path);
    if (
      expected
      && typeof expected === "object"
      && !Array.isArray(expected)
      && Object.keys(expected).some((key) => key.startsWith("$"))
    ) {
      return Object.entries(expected).every(([operator, value]) => {
        if (operator === "$exists") return actual.exists === value;
        if (operator === "$ne") return actual.value !== value;
        if (operator === "$in") return value.includes(actual.value);
        if (operator === "$lt") return actual.exists && new Date(actual.value) < new Date(value);
        return false;
      });
    }
    return actual.exists
      && (actual.value === expected
        || (actual.value && typeof actual.value === "object" && String(actual.value) === expected));
  });
}

function applyUpdate(document, update) {
  Object.assign(document, update.$set);
  for (const path of Object.keys(update.$unset || {})) {
    const segments = path.split(".");
    const finalSegment = segments.pop();
    const parent = segments.reduce((value, segment) => value?.[segment], document);
    if (parent) delete parent[finalSegment];
  }
}

function createTestApp({
  documents,
  storage,
  deleteOne,
  pinecone = null,
  authenticatedClerkId = "user_one",
  schedule = () => {},
  pdfExtractionService,
  chunkingService,
  embeddingService = null,
  onFindOne,
  lockWaitTimeoutMs = 100,
  lockPollIntervalMs = 1,
}) {
  const queries = { list: [], findOne: [], deleteOne: [], updateOne: [], create: [] };
  const model = {
    find(query) {
      queries.list.push(query);
      return {
        sort() {
          return this;
        },
        async lean() {
          return documents.filter((item) => item.clerkId === query.clerkId);
        },
      };
    },
    async findOne(query) {
      queries.findOne.push(query);
      if (onFindOne) await onFindOne(query);
      return documents.find((item) => matchesQuery(item, query)) ?? null;
    },
    async findOneAndUpdate(query, update) {
      const document = documents.find((item) => matchesQuery(item, query));
      if (!document) return null;
      applyUpdate(document, update);
      return document;
    },
    async updateOne(query, update) {
      queries.updateOne.push(query);
      const document = documents.find((item) => matchesQuery(item, query));
      if (!document) return { matchedCount: 0 };
      applyUpdate(document, update);
      return { matchedCount: 1 };
    },
    async deleteOne(query) {
      queries.deleteOne.push(query);
      if (deleteOne) return deleteOne(query);
      const index = documents.findIndex((item) => matchesQuery(item, query));
      if (index < 0) return { deletedCount: 0 };
      documents.splice(index, 1);
      return { deletedCount: 1 };
    },
    async create(document) {
      queries.create.push(document);
      if (document.deletionStatus === undefined) document.deletionStatus = "active";
      documents.push(document);
      return document;
    },
  };
  const app = express();
  app.use("/api/documents", createDocumentsRouter({
    config: {
      maxFileSizeBytes: 1024 * 1024,
      maxFilesPerUpload: 5,
      azureStorageContainerName: "syllabusgpt-documents",
      downloadUrlTtlSeconds: 300,
      geminiEmbeddingModel: "test-model",
      geminiEmbeddingDimensions: 1,
      pineconeIndexName: "test-index",
    },
    storage,
    pinecone,
    embeddingService,
    pdfExtractionService,
    chunkingService,
    schedule,
    lockWaitTimeoutMs,
    lockPollIntervalMs,
    DocumentModel: model,
    authenticate(_req, _res, next) {
      _req.authenticatedUser = {
        clerkId: authenticatedClerkId,
        userId: authenticatedClerkId === "user_one" ? userOneId : userTwoId,
      };
      next();
    },
  }));
  app.use((error, _req, res, _next) => {
    res.status(500).json({ success: false, error: "Unexpected error." });
  });
  return { app, queries };
}

function makeDocument(_id, clerkId, fileSize = 100) {
  return {
    _id,
    clerkId,
    userId: clerkId === "user_one" ? userOneId : userTwoId,
    fileName: "notes.pdf",
    originalFileName: "notes.pdf",
    blobName: `users/${clerkId}/documents/${_id}/notes.pdf`,
    containerName: "syllabusgpt-documents",
    fileSize,
    mimeType: "application/pdf",
    status: "uploaded",
    lifecycleStatus: "uploaded",
    deletionStatus: "active",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.fail("Timed out waiting for the expected state.");
}

function createPdfWorkerApp({
  documents: sharedDocuments,
  extractText = async () => ({ text: "A source passage.", numPages: 1 }),
  generateEmbedding = async () => [0.25],
  upsertChunks = async () => ({ upsertedCount: 1 }),
  deleteDocumentChunks,
  removeBlob = async () => {},
  deleteOne,
  onFindOne,
  chunks = [{ index: 0, text: "A source passage." }],
} = {}) {
  const documents = sharedDocuments || [];
  const scheduled = [];
  const storedPineconeDocuments = [];
  let namespaceDeleteCount = 0;
  const { app, queries } = createTestApp({
    documents,
    schedule(work) { scheduled.push(work); },
    storage: {
      async upload() {},
      async download() { return Buffer.from("%PDF-1.7\n"); },
      async remove(blobName) { return removeBlob(blobName); },
    },
    pdfExtractionService: { async extractText(buffer) { return extractText(buffer); } },
    chunkingService: { async splitText() { return chunks; } },
    embeddingService: {
      async generateEmbedding(text) { return generateEmbedding(text); },
      async generateEmbeddings(texts, { onProgress } = {}) {
        const embeddings = [];
        const failures = [];
        for (let index = 0; index < texts.length; index++) {
          try {
            embeddings[index] = await generateEmbedding(texts[index]);
          } catch (error) {
            embeddings[index] = null;
            failures.push({ index, error, code: "EMBEDDING_FAILED" });
          }
          await onProgress?.({
            index,
            completedChunks: index + 1,
            totalChunks: texts.length,
            failedChunks: failures.length,
            requestCount: index + 1,
          });
        }
        return { embeddings, failures, requestCount: texts.length };
      },
    },
    deleteOne,
    onFindOne,
    pinecone: {
      getVectorField() { return "embedding"; },
      async upsertChunks(vectors, namespace) {
        const result = await upsertChunks(vectors, namespace);
        storedPineconeDocuments.push(...vectors);
        return result;
      },
      async verifyDocumentsStored(ids) {
        return { verified: true, fetchedIds: ids, missingIds: [], attempts: 1 };
      },
      async getIndexStats() { return { totalVectorCount: 1, namespaceVectorCount: 1 }; },
      async deleteDocumentChunks() {
        namespaceDeleteCount++;
        if (deleteDocumentChunks) await deleteDocumentChunks();
        storedPineconeDocuments.length = 0;
      },
    },
  });
  return {
    app,
    queries,
    documents,
    scheduled,
    storedPineconeDocuments,
    get namespaceDeleteCount() { return namespaceDeleteCount; },
  };
}

async function uploadPdf(app) {
  const response = await request(app)
    .post("/api/documents/upload")
    .attach("files", Buffer.from("%PDF-1.7\n"), {
      filename: "notes.pdf",
      contentType: "application/pdf",
    });
  assert.equal(response.status, 200);
  assert.equal(response.body.results[0].success, true);
  return response.body.results[0].document.id;
}

test("deletion before ingestion starts prevents the scheduled worker from claiming or writing", async () => {
  const fixture = createPdfWorkerApp();
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];

  const deletion = await request(fixture.app).delete(`/api/documents/${uploadedId}`);
  await fixture.scheduled[0]();

  assert.equal(deletion.status, 200);
  assert.equal(fixture.namespaceDeleteCount, 1);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("persists complete Pinecone chunk IDs only after all chunks are verified", async () => {
  const fixture = createPdfWorkerApp({
    chunks: [
      { index: 0, text: "First source passage." },
      { index: 1, text: "Second source passage." },
    ],
    async upsertChunks(vectors) { return { upsertedCount: vectors.length }; },
  });
  await uploadPdf(fixture.app);
  await fixture.scheduled[0]();

  assert.equal(fixture.documents[0].pineconeChunkIdsComplete, true);
  assert.deepEqual(fixture.documents[0].pineconeChunkIds, [
    `${fixture.documents[0]._id}_0`,
    `${fixture.documents[0]._id}_1`,
  ]);
});

test("deletion during text extraction stops the worker before Pinecone upsert", async () => {
  const extractionStarted = deferred();
  const extractionGate = deferred();
  const fixture = createPdfWorkerApp({
    async extractText() {
      extractionStarted.resolve();
      await extractionGate.promise;
      return { text: "A source passage.", numPages: 1 };
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];
  const worker = fixture.scheduled[0]();
  await extractionStarted.promise;

  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await waitFor(() => document.deletionStatus === "pending");
  extractionGate.resolve();
  const [response] = await Promise.all([deletion, worker]);

  assert.equal(response.status, 200);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("deletion racing with concurrent embeddings prevents Pinecone upsert", async () => {
  const embeddingStarted = deferred();
  const embeddingGate = deferred();
  let embeddingCalls = 0;
  const fixture = createPdfWorkerApp({
    chunks: [
      { index: 0, text: "First passage." },
      { index: 1, text: "Second passage." },
    ],
    async generateEmbedding() {
      embeddingCalls++;
      embeddingStarted.resolve();
      await embeddingGate.promise;
      return [0.25];
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];
  const worker = fixture.scheduled[0]();
  await embeddingStarted.promise;

  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await waitFor(() => document.deletionStatus === "pending");
  embeddingGate.resolve();
  const [response] = await Promise.all([deletion, worker]);

  assert.equal(response.status, 200);
  assert.equal(embeddingCalls, 2);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("deletion immediately before the final pre-upsert check prevents Pinecone writes", async () => {
  const finalCheckReached = deferred();
  const finalCheckGate = deferred();
  let processingChecks = 0;
  const fixture = createPdfWorkerApp({
    onFindOne: async (query) => {
      if (query.lifecycleStatus !== "processing") return;
      processingChecks++;
      if (processingChecks === 5) {
        finalCheckReached.resolve();
        await finalCheckGate.promise;
      }
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];
  const worker = fixture.scheduled[0]();
  await finalCheckReached.promise;

  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await waitFor(() => document.deletionStatus === "pending");
  finalCheckGate.resolve();
  const [response] = await Promise.all([deletion, worker]);

  assert.equal(response.status, 200);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("deletion on another router instance waits for an in-progress Pinecone upsert", async () => {
  const upsertStarted = deferred();
  const upsertGate = deferred();
  let upsertCalls = 0;
  const fixture = createPdfWorkerApp({
    async upsertChunks() {
      upsertCalls++;
      upsertStarted.resolve();
      await upsertGate.promise;
      return { upsertedCount: 1 };
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];
  const worker = fixture.scheduled[0]();
  await upsertStarted.promise;

  const cleanupEvents = [];
  const deleteApp = createTestApp({
    documents: fixture.documents,
    storage: {
      async remove() { cleanupEvents.push("azure"); },
    },
    pinecone: {
      async deleteDocumentChunks() {
        cleanupEvents.push("pinecone");
        fixture.storedPineconeDocuments.length = 0;
      },
    },
  }).app;
  const deletion = request(deleteApp).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await waitFor(() => document.deletionStatus === "pending");
  assert.deepEqual(cleanupEvents, []);
  upsertGate.resolve();
  const [response] = await Promise.all([deletion, worker]);

  await fixture.scheduled[0]();
  assert.equal(response.status, 200);
  assert.equal(upsertCalls, 1);
  assert.deepEqual(cleanupEvents, ["pinecone", "azure"]);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("deletion does not steal a fresh ingestion lease even when an upsert takes longer than the wait limit", async () => {
  const upsertStarted = deferred();
  const upsertGate = deferred();
  const fixture = createPdfWorkerApp({
    async upsertChunks() {
      upsertStarted.resolve();
      await upsertGate.promise;
      return { upsertedCount: 1 };
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const document = fixture.documents[0];
  const worker = fixture.scheduled[0]();
  await upsertStarted.promise;

  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await waitFor(() => document.deletionStatus === "pending");
  const response = await deletion;

  assert.equal(response.status, 503);
  assert.equal(fixture.namespaceDeleteCount, 0);
  assert.equal(fixture.documents.length, 1);

  upsertGate.resolve();
  await worker;
  const retry = await request(fixture.app).delete(`/api/documents/${uploadedId}`);

  assert.equal(retry.status, 200);
  assert.equal(fixture.namespaceDeleteCount, 1);
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  assert.equal(fixture.documents.length, 0);
});

test("retry atomically recovers a stale deletion lease and continues cleanup", async () => {
  const document = makeDocument(documentId, "user_one");
  document.deletionStatus = "pending";
  document.lifecycleStatus = "deleting";
  const staleAt = new Date(Date.now() - 10_000);
  document.lifecycleLock = { owner: "abandoned-cleanup", acquiredAt: staleAt, heartbeatAt: staleAt };
  const documents = [document];
  let azureDeleteCalls = 0;
  const { app, queries } = createTestApp({
    documents,
    pinecone: { async deleteDocumentChunks() {} },
    storage: {
      async exists() { return true; },
      async remove() { azureDeleteCalls++; },
    },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 200);
  assert.equal(azureDeleteCalls, 1);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(documents.length, 0);
});

test("a worker cannot claim a document after its lifecycle enters deleting", async () => {
  const cleanupStarted = deferred();
  const cleanupGate = deferred();
  const fixture = createPdfWorkerApp({
    async deleteDocumentChunks() {
      cleanupStarted.resolve();
      await cleanupGate.promise;
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await cleanupStarted.promise;

  assert.equal(fixture.documents[0].lifecycleStatus, "deleting");
  await fixture.scheduled[0]();
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  cleanupGate.resolve();
  assert.equal((await deletion).status, 200);
});

test("a worker cannot claim a document after its lifecycle enters deleted", async () => {
  const metadataDeleteStarted = deferred();
  const metadataDeleteGate = deferred();
  const fixture = createPdfWorkerApp({
    async deleteOne(_query) {
      metadataDeleteStarted.resolve();
      await metadataDeleteGate.promise;
      fixture.documents.splice(0, 1);
      return { deletedCount: 1 };
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const deletion = request(fixture.app).delete(`/api/documents/${uploadedId}`).then((response) => response);
  await metadataDeleteStarted.promise;

  assert.equal(fixture.documents[0].lifecycleStatus, "deleted");
  await fixture.scheduled[0]();
  assert.equal(fixture.storedPineconeDocuments.length, 0);
  metadataDeleteGate.resolve();
  assert.equal((await deletion).status, 200);
});

test("simultaneous deletion requests share one cleanup and both complete safely", async () => {
  const cleanupStarted = deferred();
  const cleanupGate = deferred();
  let blobDeleteCount = 0;
  const fixture = createPdfWorkerApp({
    async deleteDocumentChunks() {
      cleanupStarted.resolve();
      await cleanupGate.promise;
    },
    async removeBlob() {
      blobDeleteCount++;
    },
  });
  const uploadedId = await uploadPdf(fixture.app);
  const firstDeletion = request(fixture.app)
    .delete(`/api/documents/${uploadedId}`)
    .then((response) => response);
  await cleanupStarted.promise;
  const secondDeletion = request(fixture.app)
    .delete(`/api/documents/${uploadedId}`)
    .then((response) => response);
  await waitFor(() => fixture.queries.updateOne.length === 2);
  cleanupGate.resolve();

  const [firstResponse, secondResponse] = await Promise.all([firstDeletion, secondDeletion]);

  assert.equal(firstResponse.status, 200);
  assert.equal(secondResponse.status, 200);
  assert.equal(fixture.namespaceDeleteCount, 1);
  assert.equal(blobDeleteCount, 1);
  assert.equal(fixture.documents.length, 0);
});

test("document schema permits supported image metadata", async () => {
  const document = new Document({
    userId: userOneId,
    clerkId: "user_one",
    fileName: "notes.png",
    originalFileName: "notes.png",
    blobName: "users/user_one/documents/123/notes.png",
    containerName: "syllabusgpt-documents",
    fileSize: 8,
    mimeType: "image/png",
    fileExtension: ".png",
    status: "uploaded",
    lifecycleStatus: "ready",
  });

  await assert.doesNotReject(document.validate());
});

test("lists only the authenticated user's documents and storage usage", async () => {
  const { app, queries } = createTestApp({
    documents: [makeDocument(documentId, "user_one", 1024), makeDocument(userTwoId, "user_two", 9000)],
    storage: {},
  });
  const response = await request(app).get("/api/documents");

  assert.equal(response.status, 200);
  assert.equal(response.body.documents.length, 1);
  assert.equal(response.body.storageUsage.totalDocuments, 1);
  assert.equal(response.body.storageUsage.totalStorageBytes, 1024);
  assert.deepEqual(queries.list, [{ clerkId: "user_one" }]);
});

test("does not let request parameters override the authenticated user's document listing", async () => {
  const { app, queries } = createTestApp({
    documents: [makeDocument(documentId, "user_one"), makeDocument(userTwoId, "user_two")],
    storage: {},
  });
  const response = await request(app).get("/api/documents?userId=user_two&clerkId=user_two");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.documents.map((document) => document.id), [documentId]);
  assert.deepEqual(queries.list, [{ clerkId: "user_one" }]);
});

test("does not sign another user's document", async () => {
  let signed = false;
  const { app, queries } = createTestApp({
    documents: [makeDocument(documentId, "user_two")],
    storage: {
      createSasUrl() {
        signed = true;
        return "https://example.test/temporary";
      },
    },
  });
  const response = await request(app).get(`/api/documents/${documentId}/preview`);

  assert.equal(response.status, 404);
  assert.equal(signed, false);
  assert.deepEqual(queries.findOne, [{
    _id: documentId,
    clerkId: "user_one",
    deletionStatus: { $ne: "pending" },
  }]);
});

test("user two cannot retrieve, preview, or download user one's document by guessing its ID", async () => {
  let sasCalls = 0;
  const { app, queries } = createTestApp({
    documents: [makeDocument(documentId, "user_one")],
    authenticatedClerkId: "user_two",
    storage: {
      async exists() { return true; },
      createSasUrl() {
        sasCalls++;
        return "https://example.test/temporary";
      },
    },
  });

  const detail = await request(app).get(`/api/documents/${documentId}`);
  const preview = await request(app).get(`/api/documents/${documentId}/preview`);
  const download = await request(app).get(`/api/documents/${documentId}/download`);

  assert.equal(detail.status, 404);
  assert.equal(preview.status, 404);
  assert.equal(download.status, 404);
  assert.equal(sasCalls, 0);
  assert.equal(queries.findOne.length, 3);
  assert.ok(queries.findOne.every((query) => query.clerkId === "user_two"));
});

test("user two cannot delete user one's document or its Azure blob", async () => {
  let removeCalls = 0;
  const { app, queries } = createTestApp({
    documents: [makeDocument(documentId, "user_one")],
    authenticatedClerkId: "user_two",
    storage: {
      async remove() { removeCalls++; },
    },
  });
  const response = await request(app).delete(`/api/documents/${documentId}?userId=user_one`);

  assert.equal(response.status, 404);
  assert.equal(removeCalls, 0);
  assert.deepEqual(queries.updateOne, []);
  assert.deepEqual(queries.deleteOne, []);
  assert.equal(queries.findOne[0].clerkId, "user_two");
});

test("deletes PDF Pinecone chunks, Azure blob, then Mongo metadata and blocks later access", async () => {
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  const events = [];
  const { app, queries } = createTestApp({
    documents,
    pinecone: {
      async deleteDocumentChunks(namespace) {
        events.push(["pinecone", namespace]);
      },
    },
    async deleteOne(query) {
      events.push(["mongo", query.clerkId]);
      documents.splice(0, 1);
      return { deletedCount: 1 };
    },
    storage: {
      async remove(blobName) {
        events.push(["azure", blobName]);
      },
    },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);
  const detail = await request(app).get(`/api/documents/${documentId}`);
  const preview = await request(app).get(`/api/documents/${documentId}/preview`);
  const download = await request(app).get(`/api/documents/${documentId}/download`);

  assert.equal(response.status, 200);
  assert.deepEqual(events, [
    ["pinecone", documentId],
    ["azure", document.blobName],
    ["mongo", "user_one"],
  ]);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(queries.deleteOne[0].clerkId, "user_one");
  assert.equal(documents.length, 0);
  assert.equal(detail.status, 404);
  assert.equal(preview.status, 404);
  assert.equal(download.status, 404);
});

test("uploads PNG images with image metadata and extension", async () => {
  const uploaded = [];
  const { app, queries } = createTestApp({
    documents: [],
    storage: {
      async upload(file) {
        uploaded.push(file);
      },
      async remove() {},
    },
  });
  const response = await request(app)
    .post("/api/documents/upload")
    .attach("files", Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), {
      filename: "notes.png",
      contentType: "image/png",
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.results[0].success, true);
  assert.equal(uploaded[0].contentType, "image/png");
  assert.match(uploaded[0].blobName, /notes\.png$/);
  assert.equal(queries.create[0].mimeType, "image/png");
  assert.equal(queries.create[0].fileExtension, ".png");
});

test("ignores a spoofed userId field and writes ownership from the authenticated Clerk session", async () => {
  const uploaded = [];
  const { app, queries } = createTestApp({
    documents: [],
    storage: {
      async upload(file) { uploaded.push(file); },
      async remove() {},
    },
  });
  const response = await request(app)
    .post("/api/documents/upload")
    .field("userId", userTwoId)
    .field("clerkId", "user_two")
    .attach("files", Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), {
      filename: "notes.png",
      contentType: "image/png",
    });

  assert.equal(response.status, 200);
  assert.equal(queries.create[0].userId, userOneId);
  assert.equal(queries.create[0].clerkId, "user_one");
  assert.match(queries.create[0].blobName, /^users\/user_one\/documents\//);
  assert.equal(uploaded[0].metadata.clerkid, "user_one");
});

test("signs image previews with their stored image MIME type", async () => {
  const document = makeDocument(documentId, "user_one");
  document.fileName = "notes.png";
  document.originalFileName = "notes.png";
  document.blobName = `users/user_one/documents/${documentId}/notes.png`;
  document.mimeType = "image/png";
  let sasOptions;
  const { app } = createTestApp({
    documents: [document],
    storage: {
      async exists() {
        return true;
      },
      createSasUrl(options) {
        sasOptions = options;
        return "https://example.test/temporary";
      },
    },
  });
  const response = await request(app).get(`/api/documents/${documentId}/preview`);

  assert.equal(response.status, 200);
  assert.equal(sasOptions.contentType, "image/png");
});

test("retains pending metadata and prevents further access when Azure deletion fails", async () => {
  const document = makeDocument(documentId, "user_one");
  const { app, queries } = createTestApp({
    documents: [document],
    pinecone: { async deleteDocumentChunks() {} },
    storage: {
      async remove() {
        throw new Error("storage unavailable");
      },
    },
  });
  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 503);
  assert.equal(document.deletionStatus, "pending");
  assert.equal(queries.updateOne.length, 2);
  assert.equal(queries.updateOne[0].clerkId, "user_one");
  assert.equal(typeof queries.updateOne[1]["lifecycleLock.owner"], "string");
  assert.deepEqual(queries.deleteOne, []);
  const detail = await request(app).get(`/api/documents/${documentId}`);
  const preview = await request(app).get(`/api/documents/${documentId}/preview`);
  assert.equal(detail.status, 404);
  assert.equal(preview.status, 404);
});

test("keeps a document pending and retries Azure after Pinecone already succeeded", async () => {
  let removeAttempts = 0;
  let pineconeAttempts = 0;
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: {
      async deleteDocumentChunks(namespace) {
        assert.equal(namespace, documentId);
        pineconeAttempts++;
      },
    },
    storage: {
      async remove(blobName) {
        assert.equal(blobName, document.blobName);
        removeAttempts++;
        if (removeAttempts === 1) throw new Error("storage unavailable");
      },
    },
  });
  const firstResponse = await request(app).delete(`/api/documents/${documentId}`);
  const retryResponse = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(firstResponse.status, 503);
  assert.equal(firstResponse.body.cleanupStatus, "pending");
  assert.equal(retryResponse.status, 200);
  assert.equal(removeAttempts, 2);
  assert.equal(pineconeAttempts, 2);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(documents.length, 0);
});

test("Pinecone failure leaves Azure and Mongo intact, then retry cleans all resources", async () => {
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  let pineconeAttempts = 0;
  let azureAttempts = 0;
  const { app, queries } = createTestApp({
    documents,
    pinecone: {
      async deleteDocumentChunks(namespace) {
        assert.equal(namespace, documentId);
        pineconeAttempts++;
        if (pineconeAttempts === 1) throw new Error("Pinecone unavailable");
      },
    },
    storage: {
      async remove() { azureAttempts++; },
    },
  });
  const firstResponse = await request(app).delete(`/api/documents/${documentId}`);
  assert.equal(firstResponse.status, 503);
  assert.equal(document.deletionStatus, "pending");
  assert.equal(azureAttempts, 0);
  assert.equal(queries.deleteOne.length, 0);
  assert.equal((await request(app).get(`/api/documents/${documentId}`)).status, 404);

  const retryResponse = await request(app).delete(`/api/documents/${documentId}`);
  assert.equal(retryResponse.status, 200);
  assert.equal(pineconeAttempts, 2);
  assert.equal(azureAttempts, 1);
  assert.equal(documents.length, 0);
  assert.equal(queries.deleteOne.length, 1);
});

test("repeated delete after completed cleanup is harmless and does no second cleanup", async () => {
  let pineconeAttempts = 0;
  let azureAttempts = 0;
  const { app } = createTestApp({
    documents: [makeDocument(documentId, "user_one")],
    pinecone: { async deleteDocumentChunks() { pineconeAttempts++; } },
    storage: { async remove() { azureAttempts++; } },
  });
  const firstResponse = await request(app).delete(`/api/documents/${documentId}`);
  const repeatedResponse = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(firstResponse.status, 200);
  assert.equal(repeatedResponse.status, 404);
  assert.equal(pineconeAttempts, 1);
  assert.equal(azureAttempts, 1);
});

test("retains pending metadata when Pinecone is unavailable for a PDF", async () => {
  const document = makeDocument(documentId, "user_one");
  let azureAttempts = 0;
  const { app, queries } = createTestApp({
    documents: [document],
    storage: { async remove() { azureAttempts++; } },
  });
  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 503);
  assert.equal(response.body.cleanupStatus, "pending");
  assert.equal(document.deletionStatus, "pending");
  assert.equal(azureAttempts, 0);
  assert.equal(queries.deleteOne.length, 0);
});

test("deletes PDF metadata and Pinecone data when the Azure blob is already missing", async () => {
  const document = makeDocument(documentId, "user_one");
  let azureDeleteCalls = 0;
  let pineconeCalls = 0;
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: {
      async deleteDocumentChunks(documentIdArg, namespace) {
        assert.equal(documentIdArg, documentId);
        assert.equal(namespace, documentId);
        pineconeCalls++;
      },
    },
    storage: {
      async exists() { return false; },
      async remove() { azureDeleteCalls++; },
    },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 200);
  assert.equal(pineconeCalls, 1);
  assert.equal(azureDeleteCalls, 0);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(documents.length, 0);
});

test("cleans up a PDF with no stored Azure blob reference", async () => {
  const document = makeDocument(documentId, "user_one");
  document.blobName = undefined;
  let azureDeleteCalls = 0;
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: { async deleteDocumentChunks() {} },
    storage: { async remove() { azureDeleteCalls++; } },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 200);
  assert.equal(azureDeleteCalls, 0);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(documents.length, 0);
});

test("cleans up a PDF whose extraction or embedding failed before chunks were stored", async () => {
  const document = makeDocument(documentId, "user_one");
  document.status = "failed";
  document.lifecycleStatus = "failed";
  let azureDeleteCalls = 0;
  let pineconeCalls = 0;
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: { async deleteDocumentChunks() { pineconeCalls++; } },
    storage: {
      async exists() { return true; },
      async remove() { azureDeleteCalls++; },
    },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 200);
  assert.equal(pineconeCalls, 1);
  assert.equal(azureDeleteCalls, 1);
  assert.equal(queries.deleteOne.length, 1);
  assert.equal(documents.length, 0);
});

test("does not swallow an arbitrary Pinecone 404 while chunks may remain", async () => {
  const document = makeDocument(documentId, "user_one");
  let azureDeleteCalls = 0;
  const { app, queries } = createTestApp({
    documents: [document],
    pinecone: {
      async deleteDocumentChunks() {
        const error = new Error("Pinecone request returned 404");
        error.code = "PINECONE_NOT_FOUND";
        throw error;
      },
    },
    storage: { async remove() { azureDeleteCalls++; } },
  });

  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 503);
  assert.equal(document.deletionStatus, "pending");
  assert.equal(azureDeleteCalls, 0);
  assert.equal(queries.deleteOne.length, 0);
});

test("keeps pending metadata when MongoDB does not confirm deletion", async () => {
  let removeAttempts = 0;
  let databaseDeleteAttempts = 0;
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: { async deleteDocumentChunks() {} },
    storage: {
      async remove() {
        removeAttempts += 1;
      },
    },
    async deleteOne() {
      databaseDeleteAttempts += 1;
      if (databaseDeleteAttempts === 1) throw new Error("database unavailable");
      return { deletedCount: 0 };
    },
  });
  const firstResponse = await request(app).delete(`/api/documents/${documentId}`);
  const retryResponse = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(firstResponse.status, 503);
  assert.equal(retryResponse.status, 503);
  assert.equal(removeAttempts, 2);
  assert.equal(document.deletionStatus, "pending");
  assert.equal(queries.deleteOne.length, 2);
  assert.equal(documents.length, 1);
});
