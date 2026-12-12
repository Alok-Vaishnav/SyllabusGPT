import type { SourceReference } from "@/data/mockResponses";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceReference[];
  createdAt: string;
  feedback?: "up" | "down";
};

export type Conversation = {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
};
