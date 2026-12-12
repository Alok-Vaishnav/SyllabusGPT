import mongoose from "mongoose";
import { loadConfig } from "../src/config.js";
import Document from "../src/models/Document.js";
import User from "../src/models/User.js";
import { createAzureBlobService } from "../src/services/azureBlobService.js";

async function main() {
  const config = loadConfig();
  const storage = createAzureBlobService(config);
  await mongoose.connect(config.mongodbUri);

  try {
    await storage.verifyPrivateContainer();
    const documents = await Document.find({ status: "uploaded" })
      .select("_id userId clerkId blobName containerName deletionStatus");
    const userIds = [...new Set(documents.map((document) => document.userId).filter(Boolean).map(String))];
    const users = await User.find({ _id: { $in: userIds } }).select("_id clerkId");
    const clerkIdsByUserId = new Map(users.map((user) => [String(user._id), user.clerkId]));
    const blobNames = await storage.listBlobNames("users/");
    const referenced = new Set();
    const missingReferences = [];
    const ownershipMismatches = [];
    const missingBlobs = [];
    const duplicateReferences = [];
    const containerMismatches = [];
    let activeDocumentCount = 0;
    let deletionPendingCount = 0;

    for (const document of documents) {
      const deletionPending = document.deletionStatus === "pending";
      if (deletionPending) deletionPendingCount += 1;
      else activeDocumentCount += 1;
      if (!document.blobName || !document.clerkId || !document.userId) {
        missingReferences.push(String(document._id));
        continue;
      }

      const expectedPrefix = `users/${encodeURIComponent(document.clerkId)}/documents/${document._id}/`;
      if (
        !document.blobName.startsWith(expectedPrefix)
        || clerkIdsByUserId.get(String(document.userId)) !== document.clerkId
      ) {
        ownershipMismatches.push(String(document._id));
      }

      if (referenced.has(document.blobName)) duplicateReferences.push(String(document._id));
      referenced.add(document.blobName);
      if (document.containerName !== config.azureStorageContainerName) {
        containerMismatches.push(String(document._id));
        continue;
      }
      if (!deletionPending && !await storage.exists(document.blobName)) {
        missingBlobs.push(String(document._id));
      }
    }

    const orphanBlobs = blobNames.filter((name) => !referenced.has(name));
    const issueCount = missingReferences.length
      + ownershipMismatches.length
      + missingBlobs.length
      + duplicateReferences.length
      + containerMismatches.length
      + orphanBlobs.length;

    console.log("Azure document consistency check");
    console.log(`Active MongoDB documents: ${activeDocumentCount}`);
    console.log(`Deletion-pending documents: ${deletionPendingCount}`);
    console.log(`Azure user document Blobs: ${blobNames.length}`);
    console.log(`Missing database references: ${missingReferences.length}`);
    console.log(`Ownership/path mismatches: ${ownershipMismatches.length}`);
    console.log(`Missing Azure Blobs: ${missingBlobs.length}`);
    console.log(`Container mismatches: ${containerMismatches.length}`);
    console.log(`Duplicate Blob references: ${duplicateReferences.length}`);
    console.log(`Orphan Azure Blobs: ${orphanBlobs.length}`);

    if (issueCount) {
      console.error("Consistency issues detected. No records or Blobs were modified.");
      process.exitCode = 1;
    } else {
      console.log("All active MongoDB document references match existing Azure Blobs.");
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  const status = Number.isInteger(error?.statusCode) ? `HTTP ${error.statusCode}` : "";
  const code = typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(error.code)
    ? error.code
    : "";
  console.error(`Consistency check failed${status || code ? ` (${[status, code].filter(Boolean).join(" · ")})` : ""}. Check the backend configuration and service availability.`);
  process.exitCode = 1;
});
