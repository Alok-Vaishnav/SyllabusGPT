import test from "node:test";
import assert from "node:assert/strict";
import { createEmbeddingService } from "../src/services/embeddingService.js";

const config = {
  geminiApiKey: "test-gemini-key",
  geminiEmbeddingModel: "gemini-embedding-2",
  geminiEmbeddingDimensions: 1024,
};

test("requests a 1024-dimensional Gemini embedding and returns only its values", async () => {
  let request;
  const expectedValues = new Array(1024).fill(0.25);
  const service = createEmbeddingService(config, {
    models: {
      async embedContent(params) {
        request = params;
        return { embeddings: [{ values: expectedValues }] };
      },
    },
  });

  const values = await service.generateEmbedding("A short sample sentence.");

  assert.equal(request.model, "gemini-embedding-2");
  assert.equal(request.contents, "A short sample sentence.");
  assert.equal(request.config.outputDimensionality, 1024);
  assert.equal(values, expectedValues);
});

test("requires an API key and non-empty text", async () => {
  assert.throws(
    () => createEmbeddingService({ geminiApiKey: "" }),
    /GEMINI_API_KEY is required/,
  );
  const service = createEmbeddingService(config, { models: { embedContent() {} } });
  await assert.rejects(service.generateEmbedding("  "), /non-empty string/);
});

test("rejects embeddings with incorrect dimensions or non-finite values", async () => {
  const wrongLength = createEmbeddingService(config, {
    models: { async embedContent() { return { embeddings: [{ values: [0.1] }] }; } },
  });
  await assert.rejects(wrongLength.generateEmbedding("test"), /expected 1024 finite numeric values/);

  const invalidValue = createEmbeddingService(config, {
    models: {
      async embedContent() {
        const values = new Array(1024).fill(0.1);
        values[10] = Number.NaN;
        return { embeddings: [{ values }] };
      },
    },
  });
  await assert.rejects(invalidValue.generateEmbedding("test"), /expected 1024 finite numeric values/);
});

test("reports rate limits and authentication failures without exposing provider errors", async () => {
  for (const [status, message] of [
    [429, "Gemini embedding rate limit reached"],
    [403, "Gemini API authentication failed"],
  ]) {
    const service = createEmbeddingService(config, {
      models: {
        async embedContent() {
          const error = new Error("sensitive provider response");
          error.status = status;
          throw error;
        },
      },
    });

    await assert.rejects(
      service.generateEmbedding("test"),
      (error) => error.message.includes(message)
        && !error.message.includes("sensitive provider response"),
    );
  }
});
