"use client";

import { useEffect, useRef, type FormEvent, type RefObject } from "react";
import {
  BookOpen,
  Bookmark,
  Copy,
  FileText,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import {
  suggestedQuestions,
  type SourceReference,
} from "@/data/mockResponses";
import ChatMessage from "@/components/home/ChatMessage";
import type { Conversation, Message } from "./types";

const welcomePrompts = [
  { title: "Explain a concept", question: suggestedQuestions[0], icon: BookOpen },
  { title: "Summarize a syllabus unit", question: suggestedQuestions[1], icon: FileText },
  { title: "Find key exam topics", question: suggestedQuestions[2], icon: Sparkles },
  { title: "Explore past questions", question: suggestedQuestions[3], icon: Bookmark },
];

interface ChatPageProps {
  activeConversation?: Conversation;
  messages: Message[];
  input: string;
  onInput: (value: string) => void;
  onSend: (event: FormEvent<HTMLFormElement>) => void;
  onClear: () => void;
  onSave: (question: string, message: Message, conversationId: string) => void;
  onCopy: (text: string) => void;
  onFeedback: (id: string, feedback: "up" | "down") => void;
  onSource: (source: SourceReference) => void;
  onSuggested: (question: string) => void;
  onToggleDocuments: () => void;
  selectedDocumentCount: number;
  showCitations: boolean;
  sending: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
}

export default function ChatPage({
  activeConversation,
  messages,
  input,
  onInput,
  onSend,
  onClear,
  onSave,
  onCopy,
  onFeedback,
  onSource,
  onSuggested,
  onToggleDocuments,
  selectedDocumentCount,
  showCitations,
  sending,
  inputRef,
  isAuthenticated,
  onRequireAuth,
}: ChatPageProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  return (
    <div className="animate-fade-slide flex min-h-0 min-w-0 flex-1 flex-col">
      <section className={`workspace-chat-panel flex min-h-0 flex-1 flex-col ${messages.length > 0 ? "overflow-hidden rounded-[18px] border border-[#f0e5cd] bg-white" : "bg-white"}`}>
        {messages.length > 0 && <div className="flex items-center justify-between gap-3 border-b border-[#ead9b5] px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#82420f] text-white">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-800">
                {activeConversation?.title ?? "AI Chat"}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Mock responses · no live AI connection
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                aria-label="Clear current conversation"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold tracking-wide text-violet-700">
              PREVIEW
            </span>
          </div>
        </div>}

        <div className={`${messages.length === 0 ? "flex flex-1 flex-col items-center justify-center px-4 py-8 text-center" : "min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#fffefa] px-4 py-5 sm:px-7 sm:py-6"}`}>
          {messages.length === 0 && (
            <div className="w-full max-w-[650px]">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
                Welcome to AI Chat
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                You can share your thoughts or ask a question about your study materials.
              </p>
              <div className="mx-auto mt-7 grid w-full max-w-[610px] gap-3 sm:grid-cols-2">
                {welcomePrompts.map(({ title, question, icon: Icon }) => (
                  <button
                    key={title}
                    type="button"
                    onClick={() =>
                      isAuthenticated ? onSuggested(question) : onRequireAuth()
                    }
                    className="group flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-[#ebe8e2] bg-white px-3.5 py-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:border-[#e8d4a9] hover:bg-[#fff9e8] hover:text-[#5d2d07]"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:text-violet-600" />
                    <span className="flex-1">{title}</span>
                    <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#e9e5e0] bg-white text-slate-500 transition group-hover:border-violet-200 group-hover:text-violet-600">›</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <div
              key={message.id}
              className={`flex ${
                message.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {message.role === "user" ? (
                <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#82420f] px-4 py-3 text-sm leading-6 text-white sm:max-w-[76%]">
                  {message.content}
                </div>
              ) : (
                <div className="w-full max-w-[820px]">
                  <div className="flex items-start gap-3">
                    <span className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#82420f] text-white">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <article className="min-w-0 flex-1 rounded-xl rounded-tl-sm border border-slate-200 bg-white p-4 sm:p-5">
                      <div className="mb-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-800">
                            SyllabusGPT
                          </span>
                          <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-violet-700">
                            SAMPLE
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">
                          {message.createdAt}
                        </span>
                      </div>
                      <ChatMessage
                        message={{
                          id: message.id,
                          role: message.role,
                          timestamp: message.createdAt,
                          content: message.content,
                          sources: message.sources,
                        }}
                        onSelectSource={onSource}
                      />
                      {showCitations && message.sources.length > 0 && (
                        <div className="mt-4 border-t border-violet-50 pt-3">
                          <p className="mb-2 text-[10px] font-bold tracking-[.14em] text-slate-400 uppercase">
                            Sample source references
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {message.sources.map((source, sourceIndex) => (
                              <button
                                key={`${source.documentName}-${source.page}-${sourceIndex}`}
                                type="button"
                                onClick={() => onSource(source)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-violet-100 bg-violet-50/70 px-2.5 py-1.5 text-xs font-semibold text-violet-800 transition hover:border-violet-300 hover:bg-violet-100"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {source.documentName} · Page {source.page}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="mt-4 flex items-center gap-1 border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          onClick={() => onCopy(message.content)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-slate-50 hover:text-violet-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSave(
                              messages
                                .slice(0, index)
                                .reverse()
                                .find((item) => item.role === "user")
                                ?.content ?? "Study answer",
                              message,
                              activeConversation?.id ?? "",
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-slate-50 hover:text-violet-700"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Save</span>
                        </button>
                        <span className="flex-1" />
                        <button
                          type="button"
                          title="Helpful"
                          aria-label="Helpful"
                          aria-pressed={message.feedback === "up"}
                          onClick={() => onFeedback(message.id, "up")}
                          className={`cursor-pointer rounded-lg p-1.5 transition ${
                            message.feedback === "up"
                              ? "bg-emerald-50 text-emerald-600"
                              : "text-slate-400 hover:bg-slate-50"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Not helpful"
                          aria-label="Not helpful"
                          aria-pressed={message.feedback === "down"}
                          onClick={() => onFeedback(message.id, "down")}
                          className={`cursor-pointer rounded-lg p-1.5 transition ${
                            message.feedback === "down"
                              ? "bg-rose-50 text-rose-600"
                              : "text-slate-400 hover:bg-slate-50"
                          }`}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  </div>
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-xl border border-violet-100 bg-[#fffdf7] px-4 py-3 text-xs text-slate-500"
            >
              <span className="typing-dot-1 h-2 w-2 rounded-full bg-violet-500" />
              <span className="typing-dot-2 h-2 w-2 rounded-full bg-violet-500" />
              <span className="typing-dot-3 h-2 w-2 rounded-full bg-violet-500" />
              Preparing a simulated response…
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className={`shrink-0 px-4 py-3 sm:px-6 sm:py-4 ${messages.length > 0 ? "border-t border-[#f0e5cd] bg-white" : "bg-white"}`}>
          {messages.length > 0 && <div className="mx-auto mb-2.5 flex max-w-[760px] flex-wrap gap-2">
            {suggestedQuestions.slice(0, 3).map((question) => (
              <button
                key={question}
                type="button"
                onClick={() =>
                  isAuthenticated ? onSuggested(question) : onRequireAuth()
                }
                className="max-w-full cursor-pointer truncate rounded-lg border border-violet-100 bg-violet-50/50 px-2.5 py-1.5 text-[11px] font-medium text-violet-700 transition hover:border-violet-300 hover:bg-violet-50"
              >
                {question}
              </button>
            ))}
          </div>}
          <form
            onSubmit={onSend}
            className="mx-auto max-w-[760px] rounded-xl border border-[#ebe8e2] bg-[#fffdf7] p-2.5 transition-colors focus-within:border-[#c69a55] focus-within:bg-white"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => onInput(event.target.value)}
              onFocus={() => {
                if (!isAuthenticated) onRequireAuth();
              }}
              readOnly={!isAuthenticated}
              rows={2}
              aria-label="Ask a study question"
              placeholder={
                isAuthenticated
                  ? "Ask a question about your study materials…"
                  : "Sign in to ask a study question"
              }
              className="min-h-[54px] w-full resize-none bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-slate-400"
            />
            <div className="flex items-center gap-2 border-t border-[#eeeae5] pt-2">
              <button
                type="button"
                onClick={onToggleDocuments}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-white hover:text-violet-700"
              >
                <FileText className="h-3.5 w-3.5" />
                Documents{selectedDocumentCount > 0 ? ` · ${selectedDocumentCount}` : ""}
              </button>
              <button
                type="button"
                onClick={() =>
                  isAuthenticated
                    ? onSuggested(suggestedQuestions[0])
                    : onRequireAuth()
                }
                className="hidden cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-white hover:text-violet-700 sm:inline-flex"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Try a prompt
              </button>
              <span className="flex-1" />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#82420f] text-white transition-colors hover:bg-[#6f370c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
          <p className="mx-auto mt-2 max-w-[760px] text-center text-[10px] text-slate-400">
            Responses and citations are prepared examples. No AI or document analysis is connected.
          </p>
        </div>
      </section>
    </div>
  );
}
