import test from "node:test";
import assert from "node:assert/strict";
import { createPdfExtractionService } from "../src/services/pdfExtractionService.js";

test("rejects non-buffer input", async () => {
  const service = createPdfExtractionService();
  await assert.rejects(
    service.extractText("not a buffer"),
    /PDF input must be a Buffer/,
  );
});

test("rejects empty buffer", async () => {
  const service = createPdfExtractionService();
  await assert.rejects(
    service.extractText(Buffer.from("")),
    /PDF buffer is empty/,
  );
});

test("rejects buffer without PDF signature", async () => {
  const service = createPdfExtractionService();
  await assert.rejects(
    service.extractText(Buffer.from("not a pdf")),
    /valid PDF signature/,
  );
});

test("rejects buffer with invalid PDF signature", async () => {
  const service = createPdfExtractionService();
  const invalidPdf = Buffer.from("NOT-PDF-");
  await assert.rejects(
    service.extractText(invalidPdf),
    /valid PDF signature/,
  );
});

test("accepts buffer with valid PDF signature", async () => {
  const service = createPdfExtractionService();
  const validPdfSignature = Buffer.from("%PDF-1.4\n%fake content");
  await assert.rejects(
    service.extractText(validPdfSignature),
    /Failed to parse PDF/,
  );
});

test("handles empty text extraction error", async () => {
  const service = createPdfExtractionService();
  const validPdfSignature = Buffer.from("%PDF-1.4\n%fake content");
  const error = await service.extractText(validPdfSignature).catch((e) => e);
  assert.ok(error.message.includes("Failed to parse PDF"));
});
