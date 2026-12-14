import type { SourceReference } from "@/data/mockResponses";
import type { RagCitation } from "@/lib/documentsApi";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceReference[];
  citations?: RagCitation[];
  responseType?: "rag" | "error";
  createdAt: string;
  feedback?: "up" | "down";
};

export type Conversation = {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
};
