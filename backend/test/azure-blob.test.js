import test from "node:test";
import assert from "node:assert/strict";
import { createAzureBlobService } from "../src/services/azureBlobService.js";
import { safeBlobFileName, validateFile } from "../src/routes/documents.js";

const storage = createAzureBlobService({
  azureStorageConnectionString: "",
  azureStorageAccountName: "testaccount",
  azureStorageAccountKey: Buffer.from("test-account-key").toString("base64"),
  azureStorageContainerName: "syllabusgpt-documents",
  downloadUrlTtlSeconds: 300,
});

test("generates a short-lived read-only SAS URL with the requested disposition", () => {
  const signedUrl = new URL(storage.createSasUrl({
    blobName: "users/user_123/documents/1234/lecture_notes.pdf",
    fileName: "Lecture Notes.pdf",
    disposition: "inline",
  }));
  assert.equal(signedUrl.hostname, "testaccount.blob.core.windows.net");
  assert.equal(signedUrl.searchParams.get("sp"), "r");
  assert.equal(signedUrl.searchParams.get("rsct"), "application/pdf");
  assert.match(signedUrl.searchParams.get("rscd") ?? "", /^inline;/);
  assert.ok(signedUrl.searchParams.has("se"));
});

test("generates an HTTPS-only, read-only SAS URL with an explicit 15-minute expiry", () => {
  const startedAt = Date.now();
  const signedUrl = new URL(storage.createSasUrl({
    blobName: "test-images/123.png",
    fileName: "sample.png",
    disposition: "inline",
    contentType: "image/png",
    expiresInSeconds: 15 * 60,
  }));
  const expiresAt = Date.parse(signedUrl.searchParams.get("se") ?? "");

  assert.equal(signedUrl.searchParams.get("sp"), "r");
  assert.equal(signedUrl.searchParams.get("spr"), "https");
  assert.equal(signedUrl.searchParams.get("rsct"), "image/png");
  assert.match(signedUrl.searchParams.get("rscd") ?? "", /^inline;/);
  assert.ok(expiresAt >= startedAt + 14 * 60 * 1000);
  assert.ok(expiresAt <= startedAt + 16 * 60 * 1000);
});

test("creates safe Azure blob filenames from untrusted filenames", () => {
  assert.equal(safeBlobFileName("../../Lecture Notes.pdf"), "Lecture_Notes.pdf");
  assert.equal(safeBlobFileName(".."), "document.pdf");
});

test("validates supported PDF and image extensions, MIME types and signatures", () => {
  assert.deepEqual(validateFile({
    originalname: "notes.pdf",
    mimetype: "application/pdf",
    buffer: Buffer.from("%PDF-1.7"),
  }), { fileType: "pdf", mimeType: "application/pdf", fileExtension: ".pdf" });
  assert.deepEqual(validateFile({
    originalname: "notes.png",
    mimetype: "image/png",
    buffer: Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  }), { fileType: "image", mimeType: "image/png", fileExtension: ".png" });
  assert.deepEqual(validateFile({
    originalname: "notes.jpg",
    mimetype: "image/jpeg",
    buffer: Buffer.from([0xFF, 0xD8, 0xFF]),
  }), { fileType: "image", mimeType: "image/jpeg", fileExtension: ".jpg" });
  assert.deepEqual(validateFile({
    originalname: "notes.webp",
    mimetype: "image/webp",
    buffer: Buffer.from("RIFFxxxxWEBP"),
  }), { fileType: "image", mimeType: "image/webp", fileExtension: ".webp" });
  assert.throws(() => validateFile({
    originalname: "notes.pdf",
    mimetype: "text/plain",
    buffer: Buffer.from("%PDF-1.7"),
  }), /Only PDF and image files/);
  assert.throws(() => validateFile({
    originalname: "notes.pdf",
    mimetype: "application/pdf",
    buffer: Buffer.from("not a pdf"),
  }), /valid PDF signature/);
  assert.throws(() => validateFile({
    originalname: "notes.gif",
    mimetype: "image/gif",
    buffer: Buffer.from("GIF89a"),
  }), /Only PDF and image files/);
  assert.equal(safeBlobFileName("notes.png", ".png"), "notes.png");
});
