export type DocumentType = "PDF" | "DOCX" | "TXT" | "Image";
export type DocumentStatus = "Uploaded" | "Processing" | "Processed" | "Failed";

export interface StudyDocument {
  id: string;
  name: string;
  type: DocumentType;
  size: string;
  fileSize: number;
  uploadDate: string;
  status: DocumentStatus;
  processingProgress?: {
    stage?: "extracting_text" | "chunking" | "generating_embeddings" | "storing_in_pinecone" | "verifying" | "ready" | "failed";
    totalChunks: number;
    completedChunks: number;
    failedChunks: number;
    error?: string;
  };
  deletionStatus?: "active" | "pending";
  storageAvailable?: boolean;
  mimeType?: string;
  pages: number;
  category: string;
  excerpt: string;
}
