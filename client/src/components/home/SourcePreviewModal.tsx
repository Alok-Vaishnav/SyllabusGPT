"use client";

import { useEffect } from "react";
import { BookOpen, FileText, MessageSquarePlus, X } from "lucide-react";

export interface PreviewModalData {
  documentName: string;
  page: number;
  snippet: string;
  type: string;
}

interface SourcePreviewModalProps {
  previewItem: PreviewModalData | null;
  onClose: () => void;
  onAskAbout: (documentName: string) => void;
}

export default function SourcePreviewModal({
  previewItem,
  onClose,
  onAskAbout,
}: SourcePreviewModalProps) {
  useEffect(() => {
    if (!previewItem) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewItem, onClose]);

  if (!previewItem) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-preview-title"
    >
      <div
        className="animate-fade-slide w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="source-preview-title"
                className="font-display text-base font-bold text-slate-900"
              >
                {previewItem.documentName}
              </h3>
              <p className="text-xs font-medium text-slate-500">
                Reference Excerpt • Page {previewItem.page}
                {previewItem.type ? ` • ${previewItem.type}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close excerpt preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/45 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <BookOpen className="h-3.5 w-3.5" />
            Highlighted Passage
          </div>
          <p className="text-sm leading-relaxed text-slate-700">
            {previewItem.snippet}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onAskAbout(previewItem.documentName);
              onClose();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:from-indigo-500 hover:to-blue-500"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Ask AI about this
          </button>
        </div>
      </div>
    </div>
  );
}
