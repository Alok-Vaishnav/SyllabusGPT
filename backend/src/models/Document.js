import mongoose from "mongoose";

const lifecycleLockSchema = new mongoose.Schema(
  {
    owner: { type: String, required: true },
    acquiredAt: { type: Date, required: true },
    heartbeatAt: { type: Date },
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
