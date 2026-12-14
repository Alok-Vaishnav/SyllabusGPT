"use client";

import { Sparkles, User } from "lucide-react";
import type { ReactNode } from "react";
import type { ChatMessageItem, SourceReference } from "@/data/mockResponses";
import Sources from "./Sources";

interface ChatMessageProps {
  message: ChatMessageItem;
  badge?: string;
  onSelectSource?: (source: SourceReference) => void;
}

function formatInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[0.9em] text-violet-800">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function FormattedContent({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let codeLines: string[] = [];
  let inCodeBlock = false;

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        blocks.push(
          <pre key={`code-${index}`} className="overflow-x-auto rounded-xl bg-workspace-text p-4 text-xs leading-5 text-white">
            <code>{codeLines.join("\n")}</code>
          </pre>,
        );
        codeLines = [];
      }
      inCodeBlock = !inCodeBlock;
      return;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      return;
    }
    if (!trimmed) {
      blocks.push(<div key={`space-${index}`} className="h-1" />);
      return;
    }

    const heading = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      blocks.push(
        <h3 key={index} className="pt-1 font-display text-sm font-bold text-workspace-text">
          {formatInlineBold(heading[1])}
        </h3>,
      );
      return;
    }

    const numberedItem = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numberedItem) {
      blocks.push(
        <div key={index} className="flex items-start gap-2.5 pl-1">
          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-violet-50 text-[10px] font-bold text-violet-700">
            {numberedItem[1]}
          </span>
          <p className="flex-1">{formatInlineBold(numberedItem[2])}</p>
        </div>,
      );
      return;
    }

    if (trimmed.startsWith("• ") || trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      blocks.push(
        <div key={index} className="flex items-start gap-2.5 pl-1">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
          <p className="flex-1">{formatInlineBold(trimmed.slice(2))}</p>
        </div>,
      );
      return;
    }

    if (/^\*\*Important\b/i.test(trimmed)) {
      blocks.push(
        <p key={index} className="rounded-lg border-l-2 border-violet-400 bg-violet-50/70 px-3 py-2 text-violet-950">
          {formatInlineBold(trimmed)}
        </p>,
      );
      return;
    }

    blocks.push(<p key={index}>{formatInlineBold(trimmed)}</p>);
  });

  if (codeLines.length > 0) {
    blocks.push(
      <pre key="code-end" className="overflow-x-auto rounded-xl bg-workspace-text p-4 text-xs leading-5 text-white">
        <code>{codeLines.join("\n")}</code>
      </pre>,
    );
  }

  return <div className="space-y-2 text-sm leading-relaxed text-workspace-text">{blocks}</div>;
}

export default function ChatMessage({
  message,
  badge,
  onSelectSource,
}: ChatMessageProps) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="animate-fade-slide flex justify-end gap-3">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-workspace-accent-soft px-4 py-3 text-sm leading-relaxed text-workspace-text sm:max-w-xl">
          <p>{message.content}</p>
          <p className="mt-1.5 text-right text-xs font-medium text-workspace-secondary">
            {message.timestamp}
          </p>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-slide flex items-start gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-workspace-accent text-workspace-text">
        <Sparkles className="h-4 w-4" />
      </div>

      <div className="max-w-[90%] flex-1 rounded-2xl rounded-tl-sm border border-slate-200/90 bg-white p-4 shadow-2xs sm:max-w-2xl sm:p-5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-indigo-700">SyllabusGPT</span>
            {badge && (
              <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-violet-700">
                {badge}
              </span>
            )}
          </div>
          <span className="text-[13px] text-slate-400">
            {message.timestamp}
          </span>
        </div>

        <FormattedContent content={message.content} />

        <Sources sources={message.sources} onSelectSource={onSelectSource} />
      </div>
    </div>
  );
}
