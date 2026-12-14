import { Router } from "express";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import multer from "multer";
import Document from "../models/Document.js";
import { createPdfExtractionService } from "../services/pdfExtractionService.js";
import { createChunkingService } from "../services/chunkingService.js";
import { createChunkInspector } from "../services/chunkInspector.js";

const PDF_SIGNATURE = Buffer.from("%PDF-");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const JPEG_SIGNATURE = Buffer.from([0xFF, 0xD8, 0xFF]);
const WEBP_SIGNATURE = Buffer.from([0x52, 0x49, 0x46, 0x46]);

export function createDocumentsRouter({
  config,
  storage,
  pinecone,
  embeddingService,
  authenticate,
  DocumentModel = Document,
  schedule = (work) => setImmediate(() => { void work(); }),
  lockWaitTimeoutMs = 30_000,
  lockPollIntervalMs = 50,
  pdfExtractionService: pdfExtractionServiceOverride,
  chunkingService: chunkingServiceOverride,
}) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxFileSizeBytes,
      files: config.maxFilesPerUpload + 1,
      fields: 10,
      parts: config.maxFilesPerUpload + 12,
    },
  }).fields([
    { name: "files", maxCount: config.maxFilesPerUpload },
    { name: "file", maxCount: 1 },
  ]);
  router.use(authenticate);

  const pdfExtractionService = pdfExtractionServiceOverride || createPdfExtractionService();
  const chunkingService = chunkingServiceOverride || createChunkingService({
    chunkSize: 1000,
    chunkOverlap: 200,
    separators: ["\n\n", "\n", ". ", " ", ""],
  });

  const embedding = embeddingService;
  const chunkInspector = createChunkInspector();

  async function processPdf(document) {
    if (document.mimeType !== "application/pdf") {
      return;
    }

    const lockOwner = randomUUID();
    let claimedDocument;
    try {
      claimedDocument = await DocumentModel.findOneAndUpdate(
        {
          _id: document._id,
          clerkId: document.clerkId,
          lifecycleStatus: "uploaded",
          deletionStatus: "active",
          lifecycleLock: { $exists: false },
        },
        {
          $set: {
            lifecycleStatus: "processing",
            lifecycleLock: { owner: lockOwner, acquiredAt: new Date(), heartbeatAt: new Date() },
          },
        },
        { returnDocument: "after" },
      );
    } catch (error) {
      console.error("PDF processing could not claim document", safeErrorCode(error));
      return;
    }
    if (!claimedDocument) return;

    const heartbeatIntervalMs = Math.max(25, Math.floor(lockWaitTimeoutMs / 3));
    const heartbeatTimer = setInterval(() => {
      void DocumentModel.updateOne(
        {
          _id: document._id,
          clerkId: document.clerkId,
          lifecycleStatus: "processing",
          "lifecycleLock.owner": lockOwner,
        },
        { $set: { "lifecycleLock.heartbeatAt": new Date() } },
      ).catch((error) => {
        console.error("PDF processing lease heartbeat failed", safeErrorCode(error));
      });
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();

    const isCurrentWorker = async () => Boolean(await DocumentModel.findOne({
      _id: document._id,
      clerkId: document.clerkId,
      lifecycleStatus: "processing",
      deletionStatus: "active",
      "lifecycleLock.owner": lockOwner,
    }));

    let finalLifecycleStatus = "failed";
    console.log("");
    console.log("PDF PROCESSING STARTED");
    console.log("- Document ID:", document._id);
    console.log("- Original Filename:", document.originalFileName);

    try {
      if (!embedding || !pinecone) {
        const error = new Error("PDF ingestion is not configured.");
        error.code = "INGESTION_NOT_CONFIGURED";
        throw error;
      }
      if (!await isCurrentWorker()) return;

      const pdfBuffer = await storage.download(document.blobName);
      if (!await isCurrentWorker()) return;
      const extractionResult = await pdfExtractionService.extractText(pdfBuffer);
      if (!await isCurrentWorker()) return;

      console.log("- Extracted Text Length:", extractionResult.text.length);
      console.log("- Number of Pages:", extractionResult.numPages);

      chunkInspector.logExtractionSuccess({
        documentId: String(document._id),
        fileName: document.originalFileName,
        extractedChars: extractionResult.text.length,
        numPages: extractionResult.numPages,
      });

      const chunks = await chunkingService.splitText(extractionResult.text, {
        documentId: String(document._id),
        fileName: document.fileName,
        numPages: extractionResult.numPages,
      });

      console.log("- Total Chunks Generated:", chunks.length);

      chunkInspector.logChunks({
        documentId: String(document._id),
        chunks,
      });

      console.log("");
      console.log("CHUNKING RESULTS");
      for (const chunk of chunks) {
        console.log(`- Chunk ${chunk.index}: ${chunk.text.length} characters`);
        if (process.env.NODE_ENV !== "production" && process.env.LOG_CHUNK_PREVIEWS === "true") {
          const preview = chunk.text.replace(/\s+/g, " ").slice(0, 120);
          console.log(`  Preview: ${preview}${chunk.text.length > 120 ? "..." : ""}`);
        }
      }

      console.log("");
      console.log("EMBEDDING RESULTS");
      console.log("- Embedding Model:", config.geminiEmbeddingModel);
      console.log("- Processing Chunks:", chunks.length);
      console.log("- Expected Dimension:", config.geminiEmbeddingDimensions);

      const vectors = [];
      let embeddingSuccessCount = 0;
      let embeddingFailureCount = 0;

      for (const chunk of chunks) {
        if (!await isCurrentWorker()) return;
        chunkInspector.logEmbeddingStatus({
          documentId: String(document._id),
          chunkNumber: chunk.index + 1,
          status: "pending",
        });
        try {
          const vector = await embedding.generateEmbedding(chunk.text);
          chunkInspector.logEmbeddingStatus({
            documentId: String(document._id),
            chunkNumber: chunk.index + 1,
            status: "generated",
            dimension: vector.length,
          });
          const chunkId = `${String(document._id)}_${chunk.index}`;
          vectors.push({
            id: chunkId,
            vector,
            metadata: {
              documentId: String(document._id),
              // Pinecone Documents stores scalar fields; normalize Mongo's ObjectId
              // so owner filters can use the exact stable string representation.
              userId: String(document.userId),
              clerkId: String(document.clerkId),
              chunkIndex: chunk.index,
              totalChunks: chunks.length,
              fileName: document.fileName,
              numPages: extractionResult.numPages,
              text: chunk.text,
            },
          });
          embeddingSuccessCount++;
        } catch (error) {
          const errorCode = safeErrorCode(error);
          console.error(`  - Chunk ${chunk.index} embedding failed:`, errorCode);
          chunkInspector.logEmbeddingStatus({
            documentId: String(document._id),
            chunkNumber: chunk.index + 1,
            status: "failed",
            errorMessage: errorCode,
          });
          embeddingFailureCount++;
        }
      }

      console.log("- Embedding Generation Success:", embeddingSuccessCount);
      console.log("- Embedding Generation Failure:", embeddingFailureCount);

      if (vectors.length === 0) {
        const error = new Error("No embeddings were generated.");
        error.code = "EMBEDDING_FAILED";
        throw error;
      }
      if (embeddingFailureCount > 0) {
        const error = new Error("One or more embeddings failed.");
        error.code = "EMBEDDING_FAILED";
        throw error;
      }

      if (!await isCurrentWorker()) return;
      const namespace = String(document._id);
      const chunkIds = vectors.map((v) => v.id);

      console.log("");
      console.log("PINECONE INSERTION");
      console.log("- Index Name:", config.pineconeIndexName);
      console.log("- Namespace:", namespace);
      console.log("- Vector Field Name:", pinecone.getVectorField());
      console.log("- Documents Submitted:", vectors.length);
      console.log("- Chunk IDs:", chunkIds);

      let upsertResult;
      try {
        upsertResult = await pinecone.upsertChunks(vectors, namespace);
        console.log("- Server-Acknowledged Upserted Count:", upsertResult.upsertedCount);
      } catch (error) {
        console.error("- Pinecone Insertion Failed:", safeErrorCode(error));
        throw error;
      }

      if (!await isCurrentWorker()) return;
      console.log("");
      console.log("VERIFICATION");
      const verifyResult = await pinecone.verifyDocumentsStored(chunkIds, namespace);
      chunkInspector.logPineconeVerification({
        documentId: String(document._id),
        chunkIds,
        fetchedIds: verifyResult.fetchedIds,
      });
      console.log("- Expected Document IDs:", chunkIds.length);
      console.log("- Successfully Retrieved Documents:", verifyResult.fetchedIds.length);
      console.log("- Missing Documents:", verifyResult.missingIds.length);
      console.log("- Fetch Attempts:", verifyResult.attempts);
      console.log("- Verification Status:", verifyResult.verified ? "PASSED" : "FAILED");

      if (!verifyResult.verified) {
        console.error("- Verification Error: Documents could not be verified after upsert.");
      }

      try {
        const statsAfter = await pinecone.getIndexStats(namespace);
        console.log("- Index Stats (eventual consistency):", {
          totalVectorCount: statsAfter.totalVectorCount,
          namespaceVectorCount: statsAfter.namespaceVectorCount,
        });
      } catch (error) {
        console.error("- Failed to get stats after verification:", safeErrorCode(error));
      }

      const finalResult = verifyResult.verified
        ? "SUCCESS"
        : verifyResult.fetchedIds.length > 0
          ? "PARTIAL"
          : "FAILED";

      console.log("");
      console.log("FINAL TERMINAL REPORT");
      console.log("PDF EXTRACTION");
      console.log("- Status: SUCCESS");
      console.log("- Extracted character count:", extractionResult.text.length);
      console.log("CHUNKING");
      console.log("- Total chunks generated:", chunks.length);
      console.log("- Chunk size: 1000");
      console.log("- Overlap: 200");
      console.log("EMBEDDINGS");
      console.log("- Model:", config.geminiEmbeddingModel);
      console.log("- Expected dimension:", config.geminiEmbeddingDimensions);
      console.log("- Generated successfully:", embeddingSuccessCount);
      console.log("- Failed:", embeddingFailureCount);
      console.log("PINECONE");
      console.log("- Index:", config.pineconeIndexName);
      console.log("- Namespace:", namespace);
      console.log("- Vector field:", pinecone.getVectorField());
      console.log("- Documents submitted:", vectors.length);
      console.log("- Documents accepted:", upsertResult.upsertedCount);
      console.log("VERIFICATION");
      console.log("- Expected document IDs:", chunkIds);
      console.log("- Successfully retrieved documents:", verifyResult.fetchedIds);
      console.log("- Missing documents:", verifyResult.missingIds);
      console.log("- Verification status:", verifyResult.verified ? "PASSED" : "FAILED");
      console.log("FINAL RESULT:", finalResult);

      if (!verifyResult.verified) {
        const error = new Error(`Pinecone verification failed (${finalResult}).`);
        error.code = "PINECONE_VERIFICATION_FAILED";
        throw error;
      }

      finalLifecycleStatus = "ready";
      console.log("");
      console.log("PDF PROCESSING COMPLETED SUCCESSFULLY");
    } catch (error) {
      console.error("");
      console.error("PDF PROCESSING FAILED:", safeErrorCode(error));
    } finally {
      clearInterval(heartbeatTimer);
      try {
        const released = await DocumentModel.updateOne(
          {
            _id: document._id,
            clerkId: document.clerkId,
            lifecycleStatus: "processing",
            deletionStatus: "active",
            "lifecycleLock.owner": lockOwner,
          },
          {
            $set: { lifecycleStatus: finalLifecycleStatus },
            $unset: { lifecycleLock: 1 },
          },
        );
        if (released.matchedCount === 0) {
          await DocumentModel.updateOne(
            { _id: document._id, clerkId: document.clerkId, "lifecycleLock.owner": lockOwner },
            { $unset: { lifecycleLock: 1 } },
          );
        }
      } catch (error) {
        console.error("PDF processing lock release failed", safeErrorCode(error));
      }
    }
  }

  router.get("/", async (req, res, next) => {
    try {
      const documents = await DocumentModel.find({ clerkId: req.authenticatedUser.clerkId })
        .sort({ createdAt: -1 })
        .lean();
      const totalStorageBytes = documents.reduce((total, document) => total + document.fileSize, 0);
      return res.json({
        success: true,
        documents: documents.map(toPublicDocument),
        storageUsage: {
          totalDocuments: documents.length,
          totalStorageBytes,
          totalStorageMegabytes: Number((totalStorageBytes / (1024 * 1024)).toFixed(2)),
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/upload", (req, res, next) => {
    upload(req, res, async (error) => {
      if (error) return next(error);
      const files = [...(req.files?.files || []), ...(req.files?.file || [])];
      if (!files.length) {
        return res.status(400).json({ success: false, error: "Attach at least one PDF or image file." });
      }
      if (files.length > config.maxFilesPerUpload) {
        return res.status(400).json({ success: false, error: "Too many files in one upload." });
      }

      const results = [];
      for (const file of files) {
        try {
          console.log("Validating file:", file.originalname, file.mimetype);
          const { fileType, mimeType, fileExtension } = validateFile(file);
          const documentId = new mongoose.Types.ObjectId();
          const originalFileName = safeFileName(file.originalname);
          const blobName = `users/${encodeURIComponent(req.authenticatedUser.clerkId)}/documents/${documentId}/${safeBlobFileName(originalFileName, fileExtension)}`;
          console.log("Uploading to Azure:", blobName);
          try {
            await storage.upload({
              blobName,
              body: file.buffer,
              contentType: mimeType,
              metadata: {
                documentid: String(documentId),
                clerkid: req.authenticatedUser.clerkId,
              },
            });
          } catch (error) {
            console.error("Azure upload failed:", safeErrorCode(error));
            try {
              await storage.remove(blobName);
            } catch (cleanupError) {
              console.error("Failed upload cleanup failed", safeErrorCode(cleanupError));
            }
            throw error;
          }
          let document;
          try {
            console.log("Saving to MongoDB:", originalFileName);
            document = await DocumentModel.create({
              _id: documentId,
              userId: req.authenticatedUser.userId,
              clerkId: req.authenticatedUser.clerkId,
              fileName: originalFileName,
              originalFileName,
              blobName,
              containerName: config.azureStorageContainerName,
              fileSize: file.size,
              mimeType,
              fileExtension,
              status: "uploaded",
              lifecycleStatus: fileType === "pdf" ? "uploaded" : "ready",
            });
          } catch (error) {
            console.error("MongoDB save failed:", safeErrorCode(error));
            try {
              await storage.remove(blobName);
            } catch (rollbackError) {
              console.error("Upload rollback failed", safeErrorCode(rollbackError));
            }
            throw error;
          }

          if (fileType === "pdf") {
            schedule(() => processPdf(document));
          }

          results.push({ success: true, document: toPublicDocument(document) });
        } catch (error) {
          console.error("Document upload failed", safeErrorCode(error));
          results.push({
            success: false,
            fileName: safeFileName(file.originalname),
            error: publicUploadError(error),
          });
        }
      }
      return res.json({ success: true, results });
    });
  });

  router.get("/:documentId/preview", (req, res, next) =>
    sendDocumentSasUrl(req, res, next, "inline"));

  router.get("/:documentId/download", (req, res, next) =>
    sendDocumentSasUrl(req, res, next, "attachment"));

  async function sendDocumentSasUrl(req, res, next, disposition) {
    try {
      const document = await findOwnedDocument(DocumentModel, req.params.documentId, req.authenticatedUser.clerkId);
      if (!document) return notFound(res);
      if (document.deletionStatus === "pending") {
        return res.status(409).json({
          success: false,
          error: "This document is pending deletion and cannot be accessed.",
        });
      }
      if (!document.blobName) return legacyStorageResponse(res);
      if (document.containerName !== config.azureStorageContainerName) {
        return res.status(409).json({
          success: false,
          error: "This document belongs to a different storage container and must be migrated.",
        });
      }
      if (!await storage.exists(document.blobName)) {
        return res.status(404).json({
          success: false,
          error: "The stored PDF is missing from Azure Blob Storage.",
        });
      }
      const url = storage.createSasUrl({
        blobName: document.blobName,
        fileName: document.originalFileName,
        disposition,
        contentType: document.mimeType || "application/pdf",
      });
      return res.json({ success: true, url, expiresIn: config.downloadUrlTtlSeconds });
    } catch (error) {
      return next(error);
    }
  }

  router.get("/:documentId", async (req, res, next) => {
    try {
      const document = await findOwnedDocument(DocumentModel, req.params.documentId, req.authenticatedUser.clerkId);
      if (!document) return notFound(res);
      if (document.deletionStatus === "pending") {
        return res.status(409).json({
          success: false,
          error: "This document is pending deletion and cannot be accessed.",
        });
      }
      return res.json({ success: true, document: toPublicDocument(document) });
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/:documentId", async (req, res, next) => {
    try {
      let document = await findOwnedDocument(
        DocumentModel,
        req.params.documentId,
        req.authenticatedUser.clerkId,
        { includeDeletionPending: true },
      );
      if (!document) return notFound(res);
      if (document.blobName && document.containerName !== config.azureStorageContainerName) {
        return res.status(409).json({
          success: false,
          error: "This document belongs to a different storage container and must be migrated.",
        });
      }

      // Set deletionStatus to pending if not already set
      await DocumentModel.updateOne(
        { _id: document._id, clerkId: req.authenticatedUser.clerkId, deletionStatus: { $ne: "pending" } },
        { $set: { deletionStatus: "pending" } },
      );
      // Note: matchedCount being 0 is OK - it just means deletionStatus was already pending

      const lockOwner = randomUUID();
      let deletionLock;

      // Recover expired processing or deletion leases only when the stored lease
      // is still stale at the atomic update. Live workers and cleanup requests
      // refresh heartbeatAt while holding the lock.
      if (["processing", "deleting"].includes(document.lifecycleStatus) && document.lifecycleLock) {
        const leaseAt = document.lifecycleLock.heartbeatAt || document.lifecycleLock.acquiredAt;
        const lockAge = Date.now() - new Date(leaseAt).getTime();
        if (lockAge > lockWaitTimeoutMs) {
          console.log("A stale document lifecycle lease was found; attempting atomic recovery.");
          const staleBefore = new Date(Date.now() - lockWaitTimeoutMs);
          const recovered = await DocumentModel.findOneAndUpdate(
            {
              _id: document._id,
              clerkId: req.authenticatedUser.clerkId,
              deletionStatus: "pending",
              lifecycleStatus: document.lifecycleStatus,
              "lifecycleLock.owner": document.lifecycleLock.owner,
              $or: [
                { "lifecycleLock.heartbeatAt": { $lt: staleBefore } },
                {
                  "lifecycleLock.heartbeatAt": { $exists: false },
                  "lifecycleLock.acquiredAt": { $lt: staleBefore },
                },
              ],
            },
            {
              $set: {
                lifecycleStatus: "deleting",
                lifecycleLock: { owner: lockOwner, acquiredAt: new Date(), heartbeatAt: new Date() },
              },
            },
            { returnDocument: "after" },
          );
          if (recovered) {
            document = recovered;
            deletionLock = recovered;
          }
        }
      }
      const deadline = Date.now() + lockWaitTimeoutMs;
      while (!deletionLock) {
        deletionLock = await DocumentModel.findOneAndUpdate(
          {
            _id: document._id,
            clerkId: req.authenticatedUser.clerkId,
            deletionStatus: "pending",
            lifecycleLock: { $exists: false },
          },
          {
            $set: {
              lifecycleStatus: "deleting",
              lifecycleLock: { owner: lockOwner, acquiredAt: new Date(), heartbeatAt: new Date() },
            },
          },
          { returnDocument: "after" },
        );
        if (deletionLock) break;

        const stillExists = await DocumentModel.findOne({
          _id: document._id,
          clerkId: req.authenticatedUser.clerkId,
        });
        if (!stillExists) return res.json({ success: true });
        if (Date.now() >= deadline) {
          return res.status(503).json({
            success: false,
            error: "Document cleanup is waiting for active processing. Retry deletion to continue cleanup.",
            cleanupStatus: "pending",
          });
        }
        await new Promise((resolve) => setTimeout(resolve, lockPollIntervalMs));
      }

      const deletionHeartbeatIntervalMs = Math.max(25, Math.floor(lockWaitTimeoutMs / 3));
      const deletionHeartbeatTimer = setInterval(() => {
        void DocumentModel.updateOne(
          {
            _id: document._id,
            clerkId: req.authenticatedUser.clerkId,
            deletionStatus: "pending",
            lifecycleStatus: "deleting",
            "lifecycleLock.owner": lockOwner,
          },
          { $set: { "lifecycleLock.heartbeatAt": new Date() } },
        ).catch((error) => {
          console.error("Document cleanup lease heartbeat failed", safeErrorCode(error));
        });
      }, deletionHeartbeatIntervalMs);
      deletionHeartbeatTimer.unref?.();

      try {
        console.log("");
        console.log("DOCUMENT CLEANUP STARTED");
        console.log("- Document ID:", document._id);
        console.log("- Stored Azure blob reference:", document.blobName ? "present" : "missing");
        console.log("- MIME Type:", document.mimeType);
        console.log("- Lifecycle Status:", document.lifecycleStatus);
        console.log("- Deletion Status:", document.deletionStatus);

        // Step 1: Delete Pinecone namespace for PDFs, including partial ingestions.
        if (document.mimeType === "application/pdf") {
          if (!pinecone) {
            const error = new Error("Pinecone cleanup is not configured.");
            error.code = "PINECONE_NOT_CONFIGURED";
            throw error;
          } else {
            await pinecone.deleteByNamespace(String(document._id));
            console.log("- Pinecone cleanup: SUCCESS");
          }
        }

        // Step 2: Delete Azure blob (if it exists)
        if (document.blobName) {
          const blobExists = typeof storage.exists === "function"
            ? await storage.exists(document.blobName)
            : true;
          if (blobExists) {
            await storage.remove(document.blobName);
            console.log("- Azure Blob cleanup: SUCCESS");
          } else {
            console.log("- Azure blob was already missing; cleanup skipped.");
          }
        } else {
          console.log("- No Azure blob reference, skipping Azure cleanup");
        }

        // Step 3: Update MongoDB lifecycleStatus to 'deleted'
        console.log("- Updating MongoDB lifecycleStatus to 'deleted'");
        const markedDeleted = await DocumentModel.updateOne(
          {
            _id: document._id,
            clerkId: req.authenticatedUser.clerkId,
            deletionStatus: "pending",
            lifecycleStatus: "deleting",
            "lifecycleLock.owner": lockOwner,
          },
          { $set: { lifecycleStatus: "deleted" } },
        );
        if (markedDeleted.matchedCount === 0) {
          throw new Error("Document lifecycle changed before cleanup completed.");
        }
        console.log("- MongoDB lifecycleStatus update: SUCCESS");

        // Step 4: Delete MongoDB document
        console.log("- Deleting MongoDB document");
        const deletion = await DocumentModel.deleteOne({
          _id: document._id,
          clerkId: req.authenticatedUser.clerkId,
          deletionStatus: "pending",
          lifecycleStatus: "deleted",
          "lifecycleLock.owner": lockOwner,
        });
        if (deletion?.deletedCount === 0) {
          // A concurrent retry may already have completed the same idempotent cleanup.
          const stillExists = await findOwnedDocument(
            DocumentModel,
            String(document._id),
            req.authenticatedUser.clerkId,
            { includeDeletionPending: true },
          );
          if (stillExists) throw new Error("Document metadata cleanup did not complete.");
        }
        console.log("- MongoDB document deletion: SUCCESS");
        console.log("DOCUMENT CLEANUP COMPLETED SUCCESSFULLY");

        clearInterval(deletionHeartbeatTimer);
        return res.json({ success: true });
      } catch (error) {
        clearInterval(deletionHeartbeatTimer);
        console.error(`Document cleanup remains pending for ${document._id}:`, safeErrorCode(error));
        try {
          await DocumentModel.updateOne(
            { _id: document._id, clerkId: req.authenticatedUser.clerkId, "lifecycleLock.owner": lockOwner },
            { $unset: { lifecycleLock: 1 } },
          );
        } catch (releaseError) {
          console.error("Document deletion lock release failed", safeErrorCode(releaseError));
        }
        return res.status(503).json({
          success: false,
          error: "Document cleanup is incomplete. Access is blocked; retry deletion to continue cleanup.",
          cleanupStatus: "pending",
        });
      }
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

export function validateFile(file) {
  const lowerName = file.originalname.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf");
  const isPng = lowerName.endsWith(".png");
  const isJpg = lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg");
  const isWebp = lowerName.endsWith(".webp");

  const validMimeTypes = [
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
  ];

  if (!validMimeTypes.includes(file.mimetype)) {
    const error = new Error("Only PDF and image files (PNG, JPG, JPEG, WEBP) are accepted.");
    error.publicMessage = error.message;
    throw error;
  }

  if (isPdf) {
    if (!file.buffer.subarray(0, 1024).includes(PDF_SIGNATURE)) {
      const error = new Error("File does not contain a valid PDF signature.");
      error.publicMessage = error.message;
      throw error;
    }
    return { fileType: "pdf", mimeType: "application/pdf", fileExtension: ".pdf" };
  }

  if (isPng) {
    if (!file.buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
      const error = new Error("File does not contain a valid PNG signature.");
      error.publicMessage = error.message;
      throw error;
    }
    return { fileType: "image", mimeType: "image/png", fileExtension: ".png" };
  }

  if (isJpg) {
    if (!file.buffer.subarray(0, 3).equals(JPEG_SIGNATURE)) {
      const error = new Error("File does not contain a valid JPEG signature.");
      error.publicMessage = error.message;
      throw error;
    }
    return { fileType: "image", mimeType: "image/jpeg", fileExtension: ".jpg" };
  }

  if (isWebp) {
    if (!file.buffer.subarray(0, 4).equals(WEBP_SIGNATURE)) {
      const error = new Error("File does not contain a valid WEBP signature.");
      error.publicMessage = error.message;
      throw error;
    }
    return { fileType: "image", mimeType: "image/webp", fileExtension: ".webp" };
  }

  const error = new Error("Only PDF and image files (PNG, JPG, JPEG, WEBP) are accepted.");
  error.publicMessage = error.message;
  throw error;
}

function safeFileName(name = "") {
  const baseName = name.replace(/\\/g, "/").split("/").pop() || "document.pdf";
  return baseName.replace(/[\u0000-\u001f\u007f]/g, "_").slice(0, 255) || "document.pdf";
}

export function safeBlobFileName(name = "", fileExtension = ".pdf") {
  const stem = name
    .replace(/\.[^.]+$/, "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
  return `${stem || "document"}${fileExtension}`;
}

function toPublicDocument(document) {
  return {
    id: String(document._id),
    fileName: document.fileName,
    originalFileName: document.originalFileName,
    fileSize: document.fileSize,
    mimeType: document.mimeType,
    status: document.status,
    lifecycleStatus: document.deletionStatus === "pending"
      ? "deleting"
      : document.lifecycleStatus ?? (document.status === "failed" ? "failed" : "ready"),
    deletionStatus: document.deletionStatus ?? "active",
    storageAvailable: Boolean(document.blobName),
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

async function findOwnedDocument(
  DocumentModel,
  documentId,
  clerkId,
  { includeDeletionPending = false } = {},
) {
  if (!mongoose.isValidObjectId(documentId)) return null;
  return DocumentModel.findOne({
    _id: documentId,
    clerkId,
    ...(includeDeletionPending ? {} : { deletionStatus: { $ne: "pending" } }),
  });
}

function notFound(res) {
  return res.status(404).json({ success: false, error: "Document not found." });
}

function legacyStorageResponse(res) {
  return res.status(409).json({
    success: false,
    error: "This document uses the previous storage provider and must be migrated before it can be accessed.",
  });
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "DOCUMENT_OPERATION_FAILED";
}

function publicUploadError(error) {
  if (error?.publicMessage) return error.publicMessage;
  if (error?.code === "LIMIT_FILE_SIZE") return "File exceeds the configured size limit.";
  if (error?.code === "LIMIT_UNEXPECTED_FILE") return "Too many files or unsupported upload field.";
  return "Unable to upload this file.";
}
