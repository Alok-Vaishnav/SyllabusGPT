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

test("embeds independent chunk inputs with bounded concurrency and preserves their order", async () => {
  let active = 0;
  let maxActive = 0;
  const service = createEmbeddingService(config, {
    models: {
      async embedContent({ contents, config: requestConfig }) {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, contents === "first" ? 8 : 2));
        active--;
        return { embeddings: [{ values: new Array(requestConfig.outputDimensionality).fill(contents.length) }] };
      },
    },
  });
  const updates = [];
  const result = await service.generateEmbeddings(["first", "second", "third", "fourth"], {
    concurrency: 3,
    onProgress(update) { updates.push(update); },
  });
  assert.equal(maxActive, 3);
  assert.equal(result.requestCount, 4);
  assert.deepEqual(result.failures, []);
  assert.equal(result.embeddings.length, 4);
  assert.deepEqual(result.embeddings.map((vector) => vector[0]), [5, 6, 5, 6]);
  assert.equal(result.embeddings.every((vector) => vector.length === 1024), true);
  assert.equal(updates.length, 4);
  assert.equal(updates.at(-1).completedChunks, 4);
});

test("retries a temporary 429 once and respects Retry-After", async () => {
  let calls = 0;
  const waits = [];
  const service = createEmbeddingService(config, {
    models: {
      async embedContent() {
        calls++;
        if (calls === 1) {
          const error = new Error("temporary provider error");
          error.status = 429;
          error.headers = new Headers({ "retry-after": "0.01" });
          throw error;
        }
        return { embeddings: [{ values: new Array(1024).fill(0.2) }] };
      },
    },
  }, { sleep: async (duration) => waits.push(duration), random: () => 0 });
  const vector = await service.generateEmbedding("retry me");
  assert.equal(vector.length, 1024);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [10]);
});

test("does not retry permanent authentication errors", async () => {
  let calls = 0;
  const service = createEmbeddingService(config, {
    models: {
      async embedContent() {
        calls++;
        const error = new Error("secret provider payload");
        error.status = 403;
        throw error;
      },
    },
  }, { sleep: async () => assert.fail("permanent errors must not retry") });
  await assert.rejects(service.generateEmbedding("no retry"), /authentication failed/);
  assert.equal(calls, 1);
});

test("returns per-chunk failures without shifting successful vector mappings", async () => {
  const service = createEmbeddingService(config, {
    models: {
      async embedContent({ contents }) {
        if (contents === "bad") {
          const error = new Error("invalid request");
          error.status = 400;
          throw error;
        }
        return { embeddings: [{ values: new Array(1024).fill(contents.length) }] };
      },
    },
  }, { sleep: async () => assert.fail("invalid request must not retry") });
  const result = await service.generateEmbeddings(["a", "bad", "ccc"]);
  assert.equal(result.embeddings[0][0], 1);
  assert.equal(result.embeddings[1], null);
  assert.equal(result.embeddings[2][0], 3);
  assert.deepEqual(result.failures.map(({ index }) => index), [1]);
});
