import mongoose from "mongoose";

const lifecycleLockSchema = new mongoose.Schema(
  {
    owner: { type: String, required: true },
    acquiredAt: { type: Date, required: true },
    heartbeatAt: { type: Date },
  },
  { _id: false },
);

const processingProgressSchema = new mongoose.Schema(
  {
    stage: {
      type: String,
      enum: ["extracting_text", "chunking", "generating_embeddings", "storing_in_pinecone", "verifying", "ready", "failed"],
    },
    startedAt: Date,
    stageStartedAt: Date,
    totalChunks: { type: Number, min: 0 },
    completedChunks: { type: Number, min: 0 },
    failedChunks: { type: Number, min: 0 },
    embeddingRequestCount: { type: Number, min: 0 },
    error: String,
  },
  { _id: false },
);

const documentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    clerkId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    originalFileName: { type: String, required: true },
    blobName: { type: String, required: true },
    containerName: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 1 },
    mimeType: {
      type: String,
      required: true,
      enum: ["application/pdf", "image/png", "image/jpeg", "image/webp"],
    },
    fileExtension: {
      type: String,
      required: true,
      lowercase: true,
      enum: [".pdf", ".png", ".jpg", ".webp"],
    },
    status: { type: String, required: true, enum: ["uploaded", "failed"], default: "uploaded" },
    lifecycleStatus: {
      type: String,
      required: true,
      enum: ["uploaded", "processing", "ready", "deleting", "deleted", "failed"],
    },
    lifecycleLock: { type: lifecycleLockSchema, default: undefined },
    processingProgress: { type: processingProgressSchema, default: undefined },
    // Written only after every chunk ID has been fetch-verified in Pinecone.
    // Older/incomplete records fall back to Documents API prefix discovery.
    pineconeChunkIds: { type: [String], default: undefined },
    pineconeChunkIdsComplete: { type: Boolean, default: false },
    deletionStatus: {
      type: String,
      required: true,
      enum: ["active", "pending"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true },
);

documentSchema.index({ clerkId:  1, createdAt: -1 });
documentSchema.index({ userId: 1, createdAt: -1 });
documentSchema.index({ blobName: 1 }, { unique: true, sparse: true });

export default mongoose.models.Document || mongoose.model("Document", documentSchema);
