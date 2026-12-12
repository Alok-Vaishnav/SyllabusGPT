"use client";

import { BookOpen, ExternalLink, FileText } from "lucide-react";
import type { SourceReference } from "@/data/mockResponses";

interface SourcesProps {
  sources: SourceReference[];
  onSelectSource?: (source: SourceReference) => void;
}

export default function Sources({ sources, onSelectSource }: SourcesProps) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-4 border-t border-slate-100 pt-3.5">
      <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
        <span>Sources used</span>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        {sources.map((source, idx) => (
          <button
            key={`${source.documentName}-${source.page}-${idx}`}
            type="button"
            onClick={() => onSelectSource?.(source)}
            className="group inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 hover:shadow-2xs"
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            <span>
              <span className="font-semibold text-slate-800 group-hover:text-indigo-700">
                {source.documentName}
              </span>
              <span className="mx-1.5 text-slate-400">–</span>
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 ring-1 ring-indigo-100">
                Page {source.page}
              </span>
            </span>
            <ExternalLink className="h-3 w-3 text-slate-400 opacity-70 transition-opacity group-hover:text-indigo-500 group-hover:opacity-100" />
          </button>
        ))}
      </div>
    </div>
  );
}
