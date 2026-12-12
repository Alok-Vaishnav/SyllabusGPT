import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createRagRouter } from "../src/routes/rag.js";

const clerkId = "user_clerk_a";
const documentId = "64b000000000000000000001";

function createTestApp(retrievalService) {
  const app = express();
  app.use(express.json());
  app.use("/api/rag", createRagRouter({
    retrievalService,
    authenticate(_req, _res, next) {
      _req.authenticatedUser = { clerkId, userId: "64b000000000000000000099" };
      next();
    },
  }));
  return app;
}

test("POST /api/rag/query returns retrieved chunks and uses authenticated Clerk identity", async () => {
  let serviceArgs;
  const app = createTestApp({
    async retrieve(args) {
      serviceArgs = args;
      return {
        query: "What is this?",
        totalResults: 1,
        chunks: [{ text: "Authorized text", documentId, fileName: "notes.pdf", chunkIndex: 0, score: 0.9 }],
      };
    },
  });

  const response = await request(app)
    .post("/api/rag/query")
    .send({ query: " What is this? ", documentIds: [documentId] });

  assert.equal(response.status, 200);
  assert.equal(serviceArgs.clerkId, clerkId);
  assert.deepEqual(serviceArgs.documentIds, [documentId]);
  assert.equal(response.body.retrieval.totalResults, 1);
  assert.equal(response.body.retrieval.chunks[0].text, "Authorized text");
});

test("rejects frontend userId or namespace fields before retrieval", async () => {
  let calls = 0;
  const app = createTestApp({ async retrieve() { calls++; return { query: "", chunks: [], totalResults: 0 }; } });

  const userIdResponse = await request(app).post("/api/rag/query").send({ query: "question", userId: "user_other" });
  const namespaceResponse = await request(app).post("/api/rag/query").send({ query: "question", namespace: "64b000000000000000000002" });

  assert.equal(userIdResponse.status, 400);
  assert.equal(namespaceResponse.status, 400);
  assert.equal(calls, 0);
});

test("validates missing, empty, whitespace-only, long queries and invalid document IDs", async () => {
  const app = createTestApp({ async retrieve() { return { query: "q", chunks: [], totalResults: 0 }; } });
  const requests = [
    {},
    { query: "" },
    { query: " \n " },
    { query: "x".repeat(4001) },
    { query: "question", documentIds: ["not-an-object-id"] },
  ];
  const responses = await Promise.all(requests.map((body) => request(app).post("/api/rag/query").send(body)));
  assert.deepEqual(responses.map((response) => response.status), [400, 400, 400, 400, 400]);
});

test("returns the no-relevant-information response for an empty retrieval", async () => {
  const app = createTestApp({ async retrieve() { return { query: "question", chunks: [], totalResults: 0 }; } });
  const response = await request(app).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 200);
  assert.equal(response.body.retrieval.totalResults, 0);
  assert.deepEqual(response.body.retrieval.chunks, []);
  assert.match(response.body.message, /No relevant information/);
});

test("maps retrieval provider failures to safe 503 responses", async () => {
  const app = createTestApp({ async retrieve() { throw new Error("private provider details"); } });
  const response = await request(app).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 503);
  assert.doesNotMatch(JSON.stringify(response.body), /private provider details/);
});

test("mounts the RAG route behind Clerk authentication", async () => {
  const app = createApp({
    config: {
      clientUrl: "http://localhost:3000",
      clerkSecretKey: "test-secret",
      maxFileSizeBytes: 1024,
      maxFilesPerUpload: 2,
      downloadUrlTtlSeconds: 300,
      ragTopK: 3,
    },
    storage: {},
  });
  const response = await request(app).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 401);
});
