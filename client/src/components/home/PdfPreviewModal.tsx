"use client";

import { Download, ExternalLink, LoaderCircle, X } from "lucide-react";
import Image from "next/image";

interface PdfPreviewModalProps {
  fileName: string;
  mimeType?: string;
  url: string | null;
  error: string | null;
  onClose: () => void;
  onDownload: () => void;
}

export default function PdfPreviewModal({
  fileName,
  mimeType = "application/pdf",
  url,
  error,
  onClose,
  onDownload,
}: PdfPreviewModalProps) {
  const isImage = mimeType.startsWith("image/");
  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${fileName}`}
      onClick={onClose}
    >
      <section
        className="flex h-[min(92vh,900px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-bold text-slate-800">{fileName}</h2>
            <p className="mt-0.5 text-xs text-slate-400">Private {isImage ? "image" : "PDF"} preview</p>
          </div>
          {url && (
            <>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Open in new tab</span>
              </a>
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label={`Close ${isImage ? "image" : "PDF"} preview`}
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        {url ? (
          isImage ? (
            <div className="relative grid min-h-0 flex-1 place-items-center overflow-auto bg-slate-100 p-4">
              <Image src={url} alt={fileName} fill unoptimized sizes="100vw" className="object-contain" />
            </div>
          ) : (
            <iframe
              title={`PDF preview: ${fileName}`}
              src={url}
              className="min-h-0 flex-1 bg-slate-100"
            />
          )
        ) : error ? (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <p className="max-w-md text-sm text-rose-600">{error}</p>
          </div>
        ) : (
          <div className="grid flex-1 place-items-center">
            <LoaderCircle className="h-7 w-7 animate-spin text-violet-500" aria-label="Loading preview" />
          </div>
        )}
      </section>
    </div>
  );
}
