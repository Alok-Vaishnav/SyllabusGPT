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
  deletionStatus?: "active" | "pending";
  storageAvailable?: boolean;
  mimeType?: string;
  pages: number;
  category: string;
  excerpt: string;
}
