import test from "node:test";
import assert from "node:assert/strict";
import { createChunkingService } from "../src/services/chunkingService.js";

test("rejects non-string input", async () => {
  const service = createChunkingService();
  await assert.rejects(
    service.splitText(123),
    /Text input must be a string/,
  );
});

test("rejects empty string", async () => {
  const service = createChunkingService();
  await assert.rejects(
    service.splitText(""),
    /Text is empty/,
  );
});

test("rejects whitespace-only string", async () => {
  const service = createChunkingService();
  await assert.rejects(
    service.splitText("   \n\t  "),
    /Text is empty/,
  );
});

test("splits short text into single chunk", async () => {
  const service = createChunkingService({ chunkSize: 1000, chunkOverlap: 200 });
  const text = "This is a short text.";
  const chunks = await service.splitText(text);

  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].index, 1);
  assert.equal(chunks[0].text, text);
  assert.equal(chunks[0].metadata.chunkIndex, 1);
  assert.equal(chunks[0].metadata.totalChunks, 1);
});

test("splits long text into multiple chunks", async () => {
  const service = createChunkingService({ chunkSize: 100, chunkOverlap: 20 });
  const text = "A".repeat(500);
  const chunks = await service.splitText(text);

  assert.ok(chunks.length > 1);
  assert.equal(chunks[0].index, 1);
  assert.equal(chunks[chunks.length - 1].metadata.totalChunks, chunks.length);
});

test("respects chunk size configuration", async () => {
  const service = createChunkingService({ chunkSize: 50, chunkOverlap: 10 });
  const text = "A".repeat(200);
  const chunks = await service.splitText(text);

  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 50 + 10);
  }
});

test("includes metadata from input", async () => {
  const service = createChunkingService({ chunkSize: 1000, chunkOverlap: 200 });
  const text = "This is a short text.";
  const customMetadata = { documentId: "123", fileName: "test.pdf" };
  const chunks = await service.splitText(text, customMetadata);

  assert.equal(chunks[0].metadata.documentId, "123");
  assert.equal(chunks[0].metadata.fileName, "test.pdf");
});

test("uses default configuration when not provided", async () => {
  const service = createChunkingService();
  const config = service.getConfig();

  assert.equal(config.chunkSize, 1000);
  assert.equal(config.chunkOverlap, 200);
  assert.deepEqual(config.separators, ["\n\n", "\n", ". ", " ", ""]);
});

test("uses custom configuration when provided", async () => {
  const service = createChunkingService({
    chunkSize: 500,
    chunkOverlap: 100,
    separators: ["\n\n", "\n"],
  });
  const config = service.getConfig();

  assert.equal(config.chunkSize, 500);
  assert.equal(config.chunkOverlap, 100);
  assert.deepEqual(config.separators, ["\n\n", "\n"]);
});

test("handles text with newlines", async () => {
  const service = createChunkingService({ chunkSize: 50, chunkOverlap: 10 });
  const text = "Line 1\nLine 2\nLine 3\nLine 4\nLine 5";
  const chunks = await service.splitText(text);

  assert.ok(chunks.length >= 1);
  assert.ok(chunks.every((chunk) => typeof chunk.text === "string"));
});
