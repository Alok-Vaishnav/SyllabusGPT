import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createDocumentsRouter } from "../src/routes/documents.js";
import Document from "../src/models/Document.js";

const userOneId = "64b000000000000000000001";
const userTwoId = "64b000000000000000000002";
const documentId = "64b000000000000000000010";

function createTestApp({ documents, storage, deleteOne, pinecone = null, authenticatedClerkId = "user_one" }) {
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
      return documents.find(
        (item) => String(item._id) === String(query._id)
          && item.clerkId === query.clerkId
          && (query.deletionStatus?.$ne !== "pending" || item.deletionStatus !== "pending"),
      ) ?? null;
    },
    async updateOne(query, update) {
      queries.updateOne.push(query);
      const document = documents.find(
        (item) => String(item._id) === String(query._id) && item.clerkId === query.clerkId,
      );
      if (!document) return { matchedCount: 0 };
      Object.assign(document, update.$set);
      return { matchedCount: 1 };
    },
    async deleteOne(query) {
      queries.deleteOne.push(query);
      if (deleteOne) return deleteOne(query);
      const index = documents.findIndex(
        (item) => String(item._id) === String(query._id)
          && item.clerkId === query.clerkId
          && item.deletionStatus === query.deletionStatus,
      );
      if (index < 0) return { deletedCount: 0 };
      documents.splice(index, 1);
      return { deletedCount: 1 };
    },
    async create(document) {
      queries.create.push(document);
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
    },
    storage,
    pinecone,
    embeddingService: null,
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
    deletionStatus: "active",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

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

test("deletes Pinecone namespace, Azure blob, then Mongo metadata and blocks later access", async () => {
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  const events = [];
  const { app, queries } = createTestApp({
    documents,
    pinecone: {
      async deleteByNamespace(namespace) {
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
    pinecone: { async deleteByNamespace() {} },
    storage: {
      async remove() {
        throw new Error("storage unavailable");
      },
    },
  });
  const response = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(response.status, 503);
  assert.equal(document.deletionStatus, "pending");
  assert.equal(queries.updateOne.length, 1);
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
      async deleteByNamespace(namespace) {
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
      async deleteByNamespace(namespace) {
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
    pinecone: { async deleteByNamespace() { pineconeAttempts++; } },
    storage: { async remove() { azureAttempts++; } },
  });
  const firstResponse = await request(app).delete(`/api/documents/${documentId}`);
  const repeatedResponse = await request(app).delete(`/api/documents/${documentId}`);

  assert.equal(firstResponse.status, 200);
  assert.equal(repeatedResponse.status, 404);
  assert.equal(pineconeAttempts, 1);
  assert.equal(azureAttempts, 1);
});

test("does not delete PDF metadata or Azure content when Pinecone is unavailable", async () => {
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
  assert.deepEqual(queries.deleteOne, []);
});

test("keeps pending metadata when MongoDB does not confirm deletion", async () => {
  let removeAttempts = 0;
  let databaseDeleteAttempts = 0;
  const document = makeDocument(documentId, "user_one");
  const documents = [document];
  const { app, queries } = createTestApp({
    documents,
    pinecone: { async deleteByNamespace() {} },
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
