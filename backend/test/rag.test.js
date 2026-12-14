import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createRagRouter } from "../src/routes/rag.js";
import { GeminiGenerationError } from "../src/services/geminiGenerationService.js";

const clerkId = "user_clerk_a";
const documentId = "64b000000000000000000001";

function createTestApp(retrievalService, generationService = { async generateAnswer() { return "grounded answer"; } }) {
  const app = express();
  app.use(express.json());
  app.use("/api/rag", createRagRouter({
    retrievalService,
    generationService,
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
        chunks: [{ text: "Authorized text", documentId, fileName: "notes.pdf", chunkId: `${documentId}_0`, chunkIndex: 0, score: 0.9 }],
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
  assert.equal(response.body.answer, "grounded answer");
  assert.equal(response.body.citations[0].documentId, documentId);
  assert.equal(response.body.citations[0].chunkId, `${documentId}_0`);
  assert.equal(response.body.citations[0].fileName, "notes.pdf");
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

test("returns the no-context answer for an empty retrieval without calling Gemini", async () => {
  let generationCalls = 0;
  const app = createTestApp({ async retrieve() { return { query: "question", chunks: [], totalResults: 0 }; } });
  const appWithoutGeneration = createTestApp(
    { async retrieve() { return { query: "question", chunks: [], totalResults: 0 }; } },
    { async generateAnswer() { generationCalls++; return "should not be used"; } },
  );
  const response = await request(appWithoutGeneration).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 200);
  assert.equal(response.body.retrieval.totalResults, 0);
  assert.deepEqual(response.body.retrieval.chunks, []);
  assert.match(response.body.answer, /uploaded documents do not contain enough information/i);
  assert.deepEqual(response.body.citations, []);
  assert.equal(response.body.answerStatus, "no_context");
  assert.equal(generationCalls, 0);
  assert.equal(await request(app).post("/api/rag/query").send({ query: "question", mode: "retrieval" }).then((r) => r.status), 200);
});

test("maps retrieval provider failures to safe 503 responses", async () => {
  const app = createTestApp({ async retrieve() { throw new Error("private provider details"); } });
  const response = await request(app).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 503);
  assert.doesNotMatch(JSON.stringify(response.body), /private provider details/);
});

test("filters low-confidence chunks, generates from the remaining authorized context, and preserves citations", async () => {
  let passedChunks;
  let requestedQuestion;
  const app = createTestApp({
    async retrieve(args) {
      assert.equal(args.clerkId, clerkId);
      return {
        query: args.query,
        totalResults: 3,
        chunks: [
          { text: "weak unrelated chunk", documentId, fileName: "Wabbit.pdf", chunkId: "weak", chunkIndex: 1, score: 0.54 },
          { text: "employment dates", documentId, fileName: "Wabbit.pdf", chunkId: "dates", chunkIndex: 2, score: 0.7167 },
          { text: "role and department", documentId, fileName: "Wabbit.pdf", chunkId: "role", chunkIndex: 3, score: 0.65, pageNumber: 4 },
        ],
      };
    },
  }, {
    async generateAnswer({ question, chunks }) {
      requestedQuestion = question;
      passedChunks = chunks;
      return "Your employment dates are in the cited Wabbit.pdf chunks.";
    },
  });

  const response = await request(app).post("/api/rag/query").send({ query: "What was my employment duration?" });

  assert.equal(response.status, 200);
  assert.equal(requestedQuestion, "What was my employment duration?");
  assert.deepEqual(passedChunks.map((chunk) => chunk.chunkId), ["dates", "role"]);
  assert.equal(response.body.answerStatus, "answered");
  assert.equal(response.body.citations.length, 2);
  assert.equal(response.body.citations[0].fileName, "Wabbit.pdf");
  assert.equal(response.body.citations[0].chunkIndex, 2);
  assert.equal(response.body.citations[0].score, 0.7167);
  assert.equal(response.body.citations[1].pageNumber, 4);
});

test("skips Gemini when retrieved scores are below the documented relevance cutoff", async () => {
  let generationCalls = 0;
  const app = createTestApp({
    async retrieve() {
      return {
        query: "What is my CGPA?",
        totalResults: 1,
        chunks: [{ text: "Employment began in 2024.", documentId, fileName: "Wabbit.pdf", chunkId: "employment", chunkIndex: 0, score: 0.42 }],
      };
    },
  }, { async generateAnswer() { generationCalls++; return "unsupported"; } });

  const response = await request(app).post("/api/rag/query").send({ query: "What is my CGPA?" });

  assert.equal(response.status, 200);
  assert.equal(response.body.answerStatus, "no_context");
  assert.match(response.body.answer, /do not contain enough information/i);
  assert.deepEqual(response.body.citations, []);
  assert.equal(generationCalls, 0);
});

test("keeps retrieval-only mode available without calling Gemini", async () => {
  let generationCalls = 0;
  const app = createTestApp({
    async retrieve() {
      return {
        query: "question",
        totalResults: 1,
        chunks: [{ text: "retrieved", documentId, fileName: "Wabbit.pdf", chunkId: "chunk-1", chunkIndex: 1, score: 0.8 }],
      };
    },
  }, { async generateAnswer() { generationCalls++; return "must not run"; } });

  const response = await request(app).post("/api/rag/query").send({ query: "question", mode: "retrieval" });

  assert.equal(response.status, 200);
  assert.equal(response.body.retrieval.totalResults, 1);
  assert.equal(response.body.retrieval.chunks[0].text, "retrieved");
  assert.equal("answer" in response.body, false);
  assert.equal(generationCalls, 0);
});

test("maps generation failures to a safe retryable API response", async () => {
  const app = createTestApp({
    async retrieve() {
      return {
        query: "question",
        totalResults: 1,
        chunks: [{ text: "context", documentId, fileName: "Wabbit.pdf", chunkId: "chunk-1", chunkIndex: 1, score: 0.8 }],
      };
    },
  }, { async generateAnswer() { throw new GeminiGenerationError("Answer generation is temporarily unavailable.", "GENERATION_UNAVAILABLE"); } });

  const response = await request(app).post("/api/rag/query").send({ query: "question" });

  assert.equal(response.status, 503);
  assert.match(response.body.error, /temporarily unavailable/i);
  assert.doesNotMatch(JSON.stringify(response.body), /provider|credential|api key/i);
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
