import mongoose from "mongoose";
import Document from "../src/models/Document.js";
import { loadConfig } from "../src/config.js";
import { createAzureBlobService } from "../src/services/azureBlobService.js";
import { createPineconeService } from "../src/services/pineconeService.js";

const config = loadConfig();
const storage = createAzureBlobService(config);
const pinecone = config.pineconeApiKey ? createPineconeService(config) : null;
const expectedFiles = new Map([
  ["Wabbit.pdf", 126],
  ["Alok-Vaishna.pdf", 90],
]);

function safeBlobReference(blobName) {
  if (!blobName) return null;
  return blobName.replace(/^users\/[^/]+/, "users/[redacted]");
}

function errorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "")
    ? error.code
    : error?.name === "PineconeNotFoundError" ? "NOT_FOUND" : "CHECK_FAILED";
}

async function inspectPendingDocuments() {
  await mongoose.connect(config.mongodbUri);
  try {
    const matches = await Document.find({ fileName: { $in: [...expectedFiles.keys()] } }).lean();
    const documents = matches.filter((document) =>
      Math.round(Number(document.fileSize) / 1024) === expectedFiles.get(document.fileName),
    );

    console.log(`Matched records by filename and approximate size: ${documents.length}`);
    for (const document of documents) {
      const id = String(document._id);
      const lockTimestamp = document.lifecycleLock?.heartbeatAt || document.lifecycleLock?.acquiredAt;
      const lockAgeSeconds = lockTimestamp
        ? Math.max(0, Math.round((Date.now() - new Date(lockTimestamp).getTime()) / 1000))
        : null;
      const hasLifecycleLock = Boolean(document.lifecycleLock?.owner);

      console.log("\nDocument status");
      console.log(JSON.stringify({
        fileName: document.fileName,
        sizeBytes: document.fileSize,
        documentId: id,
        uploadStatus: document.status || "unknown",
        processingStatus: document.lifecycleStatus || "unknown",
        deletionStatus: document.deletionStatus || "unknown",
        azureBlobReference: safeBlobReference(document.blobName),
        lifecycleLockPresent: hasLifecycleLock,
        lifecycleLeaseAgeSeconds: lockAgeSeconds,
        ingestionWorker: document.lifecycleStatus === "processing" && hasLifecycleLock && lockAgeSeconds !== null
          ? lockAgeSeconds <= 30 ? "active processing lease" : "stale processing lease; worker state unconfirmed"
          : "no active ingestion lease",
        deletionWorker: document.lifecycleStatus === "deleting" && hasLifecycleLock && lockAgeSeconds !== null
          ? lockAgeSeconds <= 30 ? "active cleanup lease" : "stale cleanup lease; retry can recover"
          : "no active cleanup lease",
      }, null, 2));

      if (document.blobName) {
        try {
          console.log(`Azure blob exists: ${await storage.exists(document.blobName) ? "yes" : "no"}`);
        } catch (error) {
          console.log(`Azure blob exists: unknown (${errorCode(error)})`);
        }
      } else {
        console.log("Azure blob exists: no stored blob reference");
      }

      if (document.mimeType !== "application/pdf") {
        console.log("Pinecone namespace: not applicable (not a PDF)");
      } else if (!pinecone) {
        console.log("Pinecone namespace/documents: unknown (Pinecone is not configured)");
      } else {
        try {
          const stats = await pinecone.getIndexStats(id);
          const namespaceExists = Object.hasOwn(stats.namespaces, id);
          console.log(`Pinecone namespace exists: ${namespaceExists ? "yes" : "no"}`);
          console.log(`Pinecone documents remaining: ${stats.namespaceVectorCount}`);
        } catch (error) {
          console.log(`Pinecone namespace/documents: unknown (${errorCode(error)})`);
        }
      }
    }

    for (const [fileName, expectedSizeKb] of expectedFiles) {
      if (!documents.some((document) => document.fileName === fileName)) {
        console.log(`\nNo matching MongoDB record for ${fileName} at approximately ${expectedSizeKb} KB.`);
      }
    }
  } finally {
    await mongoose.disconnect();
  }
}

inspectPendingDocuments().catch((error) => {
  console.error("Inspection failed:", errorCode(error));
  process.exitCode = 1;
});
