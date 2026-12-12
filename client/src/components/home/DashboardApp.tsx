"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { useAuth, useClerk } from "@clerk/nextjs";
import {
  ArrowDownAZ, ArrowRight, Bell, BookOpenCheck, CircleAlert,
  Bookmark, Check, ChevronDown, ChevronRight, Clock3, CloudUpload,
  Download, FileCode2, FileSearch, FileSpreadsheet, FileText, FolderOpen,
  GraduationCap, Grid2X2, History, Image, List, LockKeyhole, LogOut, Menu,
  MessageSquare, MessageSquareText, PanelLeftClose, PanelLeftOpen, UserRound,
  Pencil, Plus, RotateCcw, Search, Send, Settings2, Sparkles, Star, Trash2, Upload,
  X, type LucideIcon,
} from "lucide-react";
import { type DocumentType, type StudyDocument } from "@/data/mockDocuments";
import ChatMessage from "@/components/home/ChatMessage";
import { getDemoResponse, suggestedQuestions, type SourceReference } from "@/data/mockResponses";
import type { WorkspaceUser } from "@/types/auth";
import ChatPage from "@/components/home/chat/ChatPage";
import type { Conversation, Message } from "@/components/home/chat/types";
import { AppButton, PageHeading } from "@/components/home/shared/ui";
import SourcePreviewModal, { type PreviewModalData } from "@/components/home/SourcePreviewModal";
import PdfPreviewModal from "@/components/home/PdfPreviewModal";
import {
  deleteDocument as deleteDocumentRequest,
  getApiHealth,
  getDocumentDownloadUrl,
  getDocumentPreviewUrl,
  getDocuments,
  queryRag,
  uploadPdf,
  type ApiDocument,
  type ApiStorageUsage,
  type RagQueryResponse,
} from "@/lib/documentsApi";

type PageId = "overview" | "documents" | "chat" | "search" | "saved" | "history" | "profile" | "settings";
type SavedAnswer = { id: string; question: string; answer: string; sources: SourceReference[]; savedAt: string; conversationId: string };
type Preferences = { theme: "light" | "soft"; notifications: boolean; compactCards: boolean; showCitations: boolean };
type PersistedState = { conversations: Conversation[]; savedAnswers: SavedAnswer[]; recentSearches: string[]; preferences: Preferences; selectedDocumentIds: string[] };
type UploadItem = { id: string; file: File; progress: number; status: "queued" | "uploading" | "uploaded" | "failed"; error?: string; validationError?: string };
type PdfPreviewState = { documentId: string; fileName: string; mimeType: string; url: string | null; error: string | null };

const STORAGE_KEY = "syllabusgpt-workspace-v1";
const navigation: { id: PageId; label: string; icon: LucideIcon; section?: string }[] = [
  { id: "chat", label: "AI Chat", icon: MessageSquareText },
  { id: "documents", label: "My Documents", icon: FileText },
  { id: "history", label: "Chat History", icon: History },
  { id: "profile", label: "Profile", icon: UserRound },
  { id: "settings", label: "Settings", icon: Settings2 },
];

const initialPreferences: Preferences = { theme: "light", notifications: true, compactCards: false, showCitations: true };
const initialConversations: Conversation[] = [
  {
    id: "sample-chat-osi",
    title: "OSI layers & protocols",
    updatedAt: "Just now",
    messages: [
      {
        id: "sample-question-osi",
        role: "user",
        content: "Can you explain how the OSI model is organized?",
        sources: [],
        createdAt: "10:42 AM",
      },
      {
        id: "sample-answer-osi",
        role: "assistant",
        content:
          "### The OSI model at a glance\n\nThe **OSI model** describes network communication in seven layers, from physical signals to user-facing applications.\n\n1. **Lower layers:** Physical, Data Link, and Network move data across a network.\n2. **Transport:** TCP or UDP carries data between applications.\n3. **Upper layers:** Session, Presentation, and Application manage conversations, formatting, and network services.\n\n**Important:** Each layer has a distinct responsibility; this makes complex network communication easier to reason about.",
        sources: [
          {
            documentName: "Computer Networks.pdf",
            page: 12,
            snippet:
              "The OSI reference model separates network communication into seven layers, each with a defined role.",
          },
          {
            documentName: "Previous Year Question Paper.pdf",
            page: 4,
            snippet:
              "Compare the OSI architecture with the TCP/IP suite and describe the Data Link layer.",
          },
        ],
        createdAt: "10:42 AM",
      },
    ],
  },
  {
    id: "sample-chat-normalization",
    title: "Normal forms in DBMS",
    updatedAt: "Yesterday",
    messages: [
      {
        id: "sample-question-normalization",
        role: "user",
        content: "What is the difference between 3NF and BCNF?",
        sources: [],
        createdAt: "Yesterday",
      },
      {
        id: "sample-answer-normalization",
        role: "assistant",
        content:
          "Both forms reduce redundancy. **BCNF is stricter than 3NF**: every determinant must be a candidate key in BCNF, while 3NF permits a dependency when its dependent attribute is prime.\n\n• Check functional dependencies first.\n• Identify candidate keys and prime attributes.\n• Verify whether each determinant is a superkey.",
        sources: [
          {
            documentName: "DBMS Notes.pdf",
            page: 8,
            snippet:
              "Compare 1NF, 2NF, 3NF, and BCNF; a relation is in BCNF when every determinant is a candidate key.",
          },
        ],
        createdAt: "Yesterday",
      },
    ],
  },
  {
    id: "sample-chat-deadlock",
    title: "Deadlock prevention strategies",
    updatedAt: "3 days ago",
    messages: [
      {
        id: "sample-question-deadlock",
        role: "user",
        content: "How can an operating system prevent deadlock?",
        sources: [],
        createdAt: "3 days ago",
      },
      {
        id: "sample-answer-deadlock",
        role: "assistant",
        content:
          "A system can prevent deadlock by ensuring at least one of the four necessary conditions cannot hold. Common strategies include requesting resources in a fixed order, allowing preemption where safe, or avoiding hold-and-wait.",
        sources: [
          {
            documentName: "Operating Systems Notes.docx",
            page: 12,
            snippet:
              "A deadlock situation can arise when mutual exclusion, hold and wait, no preemption, and circular wait all hold simultaneously.",
          },
        ],
        createdAt: "3 days ago",
      },
    ],
  },
  {
    id: "sample-chat-graphs",
    title: "Graph traversal revision",
    updatedAt: "2 weeks ago",
    messages: [
      {
        id: "sample-question-graphs",
        role: "user",
        content: "When should I use BFS instead of DFS?",
        sources: [],
        createdAt: "2 weeks ago",
      },
      {
        id: "sample-answer-graphs",
        role: "assistant",
        content:
          "**Breadth-first search (BFS)** explores neighbors level by level and finds shortest paths in unweighted graphs. **Depth-first search (DFS)** follows a branch deeply before backtracking and is useful for reachability and traversal tasks.",
        sources: [
          {
            documentName: "Data Structures.pdf",
            page: 34,
            snippet:
              "Graph traversals include breadth-first and depth-first exploration strategies.",
          },
        ],
        createdAt: "2 weeks ago",
      },
    ],
  },
];

function prettySize(size: number) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function prettyStorageSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function toStudyDocument(document: ApiDocument): StudyDocument {
  const isPdf = document.mimeType === "application/pdf";
  const isImage = document.mimeType?.startsWith("image/");
  const type = isPdf ? "PDF" : isImage ? "Image" : "PDF";
  const category = isPdf ? "PDF document" : isImage ? "Image" : "Document";
  return {
    id: document.id,
    name: document.fileName,
    type,
    size: prettySize(document.fileSize),
    fileSize: document.fileSize,
    uploadDate: document.createdAt,
    status: document.status === "uploaded" ? "Uploaded" : "Failed",
    deletionStatus: document.deletionStatus,
    storageAvailable: document.storageAvailable,
    mimeType: document.mimeType,
    pages: 0,
    category,
    excerpt: "",
  };
}

function todayLabel() {
  return new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function timeLabel() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function friendlyDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const safe = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return <>{text.split(new RegExp(`(${safe})`, "ig")).map((part, index) => part.toLowerCase() === query.toLowerCase() ? <mark key={index} className="rounded bg-amber-100 px-0.5 text-amber-950">{part}</mark> : part)}</>;
}

function AppModal({ title, children, onClose, width = "max-w-lg" }: { title: string; children: React.ReactNode; onClose: () => void; width?: string }) {
  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()} className={`relative max-h-[90vh] w-full ${width} overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8`}>
      <button aria-label="Close dialog" onClick={onClose} className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
      {children}
    </section>
  </div>;
}

function DocumentGlyph({ type, className = "h-5 w-5" }: { type: DocumentType; className?: string }) {
  const Icon = type === "PDF" ? FileText : type === "DOCX" ? FileSpreadsheet : type === "Image" ? Image : FileCode2;
  const color = type === "PDF" ? "bg-rose-50 text-rose-600" : type === "DOCX" ? "bg-blue-50 text-blue-600" : type === "Image" ? "bg-slate-100 text-slate-600" : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${color}`}><Icon className={className} /></span>;
}

export default function DashboardApp({ user, isAuthenticated }: { user: WorkspaceUser | null; isAuthenticated: boolean }) {
  const { getToken } = useAuth();
  const { openUserProfile, signOut } = useClerk();
  const [page, setPage] = useState<PageId>("chat");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [loginPromptOpen, setLoginPromptOpen] = useState(false);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentError, setDocumentError] = useState("");
  const [storageUsage, setStorageUsage] = useState<ApiStorageUsage>({
    totalDocuments: 0,
    totalStorageBytes: 0,
    totalStorageMegabytes: 0,
  });
  const [uploadMaxFileSize, setUploadMaxFileSize] = useState(0);
  const [uploadLimitError, setUploadLimitError] = useState("");
  const [uploadQueue, setUploadQueue] = useState<UploadItem[]>([]);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<StudyDocument | null>(null);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState("");
  const [savedAnswers, setSavedAnswers] = useState<SavedAnswer[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(initialPreferences);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [ragTestLoading, setRagTestLoading] = useState(false);
  const [ragTestResult, setRagTestResult] = useState<{
    status: number;
    payload: RagQueryResponse | null;
    error?: string;
  } | null>(null);
  const [fileDrag, setFileDrag] = useState(false);
  const [preview, setPreview] = useState<PreviewModalData | null>(null);
  const [docQuery, setDocQuery] = useState("");
  const [docType, setDocType] = useState<"All" | DocumentType>("All");
  const [docSort, setDocSort] = useState("recent");
  const [docView, setDocView] = useState<"grid" | "list">("grid");
  const [historyQuery, setHistoryQuery] = useState("");
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadInProgress = useRef(false);
  const documentsRequestId = useRef(0);
  const activeConversation = activeConversationId
    ? conversations.find((conversation) => conversation.id === activeConversationId)
    : undefined;
  const messages = activeConversation?.messages ?? [];
  const userStorageKey = `${STORAGE_KEY}:${user?.id ?? "anonymous"}`;

  const refreshDocuments = useCallback(async () => {
    const requestId = ++documentsRequestId.current;
    const token = await getToken();
    if (!token) throw new Error("Your session expired. Sign in again and retry.");
    const response = await getDocuments(token);
    if (requestId !== documentsRequestId.current) return [];
    const nextDocuments = response.documents.map(toStudyDocument);
    setStorageUsage(response.storageUsage);
    setDocuments(nextDocuments);
    setSelectedDocumentIds((current) => current.filter((id) => nextDocuments.some((doc) => doc.id === id)));
    setDocumentError("");
    return nextDocuments;
  }, [getToken]);

  useEffect(() => {
    const restoreState = () => {
      try {
        const raw = localStorage.getItem(userStorageKey);
        if (raw) {
          const saved = JSON.parse(raw) as Partial<PersistedState>;
          if (Array.isArray(saved.selectedDocumentIds)) setSelectedDocumentIds(saved.selectedDocumentIds);
          if (Array.isArray(saved.conversations)) {
            const personalConversations = saved.conversations.filter((conversation) => conversation.id !== "conversation-welcome");
            setConversations(personalConversations);
            setActiveConversationId(personalConversations[0]?.id ?? "");
          }
          if (Array.isArray(saved.savedAnswers)) setSavedAnswers(saved.savedAnswers.filter((answer) => answer.conversationId !== "conversation-welcome"));
          if (Array.isArray(saved.recentSearches)) setRecentSearches(saved.recentSearches);
          if (saved.preferences) setPreferences({ ...initialPreferences, ...saved.preferences });
        }
      } catch {
        localStorage.removeItem(userStorageKey);
      }
      setHydrated(true);
    };
    const timer = window.setTimeout(restoreState, 0);
    return () => window.clearTimeout(timer);
  }, [userStorageKey]);

  useEffect(() => {
    if (!hydrated) return;
    const data: PersistedState = { conversations, savedAnswers, recentSearches, preferences, selectedDocumentIds };
    localStorage.setItem(userStorageKey, JSON.stringify(data));
  }, [hydrated, conversations, savedAnswers, recentSearches, preferences, selectedDocumentIds, userStorageKey]);

  useEffect(() => {
    if (!hydrated) return;
    setDocuments([]);
    setStorageUsage({
      totalDocuments: 0,
      totalStorageBytes: 0,
      totalStorageMegabytes: 0,
    });
    setUploadQueue([]);
    setPdfPreview(null);
    setDeleteDoc(null);
    if (!isAuthenticated) {
      setSelectedDocumentIds([]);
      setDocumentsLoading(false);
      return;
    }

    let active = true;
    setDocumentsLoading(true);
    setDocumentError("");
    void refreshDocuments()
      .catch((error: unknown) => {
        console.error("Failed to load documents:", error);
        if (active) setDocumentError(error instanceof Error ? error.message : "Could not load your documents.");
      })
      .finally(() => {
        if (active) setDocumentsLoading(false);
      });
    void getApiHealth()
      .then((health) => {
        const maxFileSizeBytes = health.upload?.maxFileSizeBytes;
        if (typeof maxFileSizeBytes === "number" && maxFileSizeBytes > 0) {
          setUploadMaxFileSize(maxFileSizeBytes);
          setUploadLimitError("");
        }
      })
      .catch((error: unknown) => {
        setUploadLimitError(error instanceof Error ? error.message : "Could not load the upload size limit.");
      });
    return () => {
      active = false;
      documentsRequestId.current += 1;
    };
  }, [hydrated, isAuthenticated, refreshDocuments, user?.id]);

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
    return () => { delete document.documentElement.dataset.theme; };
  }, [preferences.theme]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);

  const requireAuth = (action?: () => void) => {
    if (!isAuthenticated) { setLoginPromptOpen(true); return; }
    action?.();
  };

  const choosePage = (nextPage: PageId) => {
    setPage(nextPage);
    setMobileNavOpen(false);
    setContextDrawerOpen(false);
    setProfileOpen(false);
  };

  const handleSignOut = async () => {
    try {
      await signOut({ redirectUrl: "/" });
    } catch {
      showToast("Could not sign out. Check your connection and try again.");
    }
  };

  const handleFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    requireAuth(() => {
      const incoming = files.map((file): UploadItem => {
        const lowerName = file.name.toLowerCase();
        const isPdf = lowerName.endsWith(".pdf");
        const isPng = lowerName.endsWith(".png");
        const isJpg = lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg");
        const isWebp = lowerName.endsWith(".webp");
        const isImage = isPng || isJpg || isWebp;
        const validMimeTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
        const hasValidMime = !file.type || validMimeTypes.includes(file.type);
        const validationError = !isPdf && !isImage
          ? "Unsupported format. Choose PDF, PNG, JPG, JPEG, or WEBP. GIF and other formats are not supported."
          : !hasValidMime
            ? "This file does not match a supported format. Choose PDF, PNG, JPG, JPEG, or WEBP."
            : file.size === 0
              ? "This file is empty."
            : uploadMaxFileSize > 0 && file.size > uploadMaxFileSize
              ? `File is too large. Upload a PDF or image ${prettyStorageSize(uploadMaxFileSize)} or smaller.`
              : undefined;
        return {
          id: makeId("upload"),
          file,
          progress: 0,
          status: validationError ? "failed" : "queued",
          ...(validationError ? { error: validationError, validationError } : {}),
        };
      });
      setUploadQueue((current) => [...current, ...incoming]);
      choosePage("documents");
      const invalidCount = incoming.filter((item) => item.validationError).length;
      if (invalidCount) {
        const oversizedCount = incoming.filter((item) => item.validationError?.includes("too large")).length;
        const unsupportedCount = incoming.filter((item) => /format|type/i.test(item.validationError ?? "")).length;
        if (oversizedCount && uploadMaxFileSize > 0) {
          showToast(`Upload PDF and image files ${prettyStorageSize(uploadMaxFileSize)} or smaller.`);
        } else if (unsupportedCount) {
          showToast("Unsupported format. Choose PDF, PNG, JPG, JPEG, or WEBP. GIF and other formats are not supported.");
        } else {
          showToast(`${invalidCount} selected file${invalidCount === 1 ? " needs" : "s need"} attention before upload.`);
        }
      }
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault(); setFileDrag(false);
    if (!isAuthenticated) { setLoginPromptOpen(true); return; }
    handleFiles(event.dataTransfer.files);
  };

  const removeQueuedFile = (id: string) => {
    setUploadQueue((current) => current.filter((item) => item.id !== id || item.status === "uploading"));
  };

  const uploadQueuedFiles = async () => {
    if (uploadInProgress.current) return;
    const pending = uploadQueue.filter(
      (item) => item.status === "queued" || (item.status === "failed" && !item.validationError),
    );
    if (!pending.length) return;

    uploadInProgress.current = true;
    try {
      const token = await getToken();
      if (!token) {
        setLoginPromptOpen(true);
        showToast("Your session expired. Sign in again to upload files.");
        return;
      }
      let sizeLimitHit = false;
      const outcomes = await Promise.all(pending.map(async (item) => {
        setUploadQueue((current) => current.map((entry) => entry.id === item.id
          ? { ...entry, status: "uploading", progress: 0, error: undefined }
          : entry));
        try {
          const uploaded = await uploadPdf(token, item.file, (progress) => {
            setUploadQueue((current) => current.map((entry) => entry.id === item.id ? { ...entry, progress } : entry));
          });
          setDocuments((current) => [toStudyDocument(uploaded), ...current.filter((doc) => doc.id !== uploaded.id)]);
          setUploadQueue((current) => current.map((entry) => entry.id === item.id
            ? { ...entry, status: "uploaded", progress: 100, error: undefined }
            : entry));
          return true;
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : "The file upload failed.";
          sizeLimitHit ||= /too large|exceeds.*limit/i.test(errorMessage);
          const message = /too large|exceeds.*limit/i.test(errorMessage)
            ? `File is too large. Upload a PDF or image ${uploadMaxFileSize > 0 ? `${prettyStorageSize(uploadMaxFileSize)} or smaller` : "within the server's size limit"}.`
            : errorMessage;
          setUploadQueue((current) => current.map((entry) => entry.id === item.id
            ? { ...entry, status: "failed", error: message }
            : entry));
          return false;
        }
      }));

      const succeeded = outcomes.filter(Boolean).length;
      if (succeeded) {
        try {
          await refreshDocuments();
        } catch (error) {
          setDocumentError(error instanceof Error ? error.message : "Could not refresh your document library.");
        }
      }
      const failed = outcomes.length - succeeded;
      showToast(failed
        ? sizeLimitHit
          ? `Upload PDF and image files ${uploadMaxFileSize > 0 ? `${prettyStorageSize(uploadMaxFileSize)} or smaller` : "within the server's size limit"}.`
          : `${succeeded} uploaded; ${failed} failed. Review each file for details.`
        : `${succeeded} file${succeeded === 1 ? "" : "s"} uploaded successfully.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not start the PDF uploads.");
    } finally {
      uploadInProgress.current = false;
    }
  };

  const filteredDocuments = useMemo(() => {
    const query = docQuery.trim().toLowerCase();
    const result = documents.filter((doc) => (docType === "All" || doc.type === docType) && (!query || `${doc.name} ${doc.type} ${doc.category} ${doc.excerpt}`.toLowerCase().includes(query)));
    return result.sort((a, b) => docSort === "name" ? a.name.localeCompare(b.name) : docSort === "oldest" ? new Date(a.uploadDate).getTime() - new Date(b.uploadDate).getTime() : new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime());
  }, [documents, docQuery, docType, docSort]);

  const allSearchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return documents.flatMap((doc) => {
      const content = `${doc.name} ${doc.category} ${doc.excerpt}`;
      const index = content.toLowerCase().indexOf(query);
      return index < 0 ? [] : [{ doc, excerpt: `${index > 35 ? "…" : ""}${content.slice(Math.max(0, index - 35), Math.min(content.length, index + query.length + 85))}${index + query.length + 85 < content.length ? "…" : ""}`, page: Math.max(1, Math.min(doc.pages, 1 + Math.floor(index / 280))) }];
    });
  }, [documents, searchQuery]);

  const saveSearch = (value: string) => {
    const cleaned = value.trim();
    if (!cleaned) return;
    setRecentSearches((current) => [cleaned, ...current.filter((term) => term.toLowerCase() !== cleaned.toLowerCase())].slice(0, 6));
  };

  const submitGlobalSearch = (event: FormEvent) => {
    event.preventDefault();
    requireAuth(() => {
      setSearchQuery(globalSearch);
      setSearchSubmitted(true);
      saveSearch(globalSearch);
      choosePage("search");
    });
  };

  const beginNewConversation = () => requireAuth(() => {
    const conversation: Conversation = { id: makeId("chat"), title: "New study conversation", updatedAt: "Just now", messages: [] };
    setConversations((current) => [conversation, ...current]);
    setActiveConversationId(conversation.id);
    setChatInput("");
    choosePage("chat");
  });

  const sendMessage = (event: FormEvent) => {
    event.preventDefault();
    requireAuth(() => {
      const question = chatInput.trim();
      if (!question || sending) return;
      const conversation = activeConversation ?? { id: makeId("chat"), title: question, updatedAt: "Just now", messages: [] };
      const conversationId = conversation.id;
      const userMessage: Message = { id: makeId("question"), role: "user", content: question, sources: [], createdAt: timeLabel() };
      if (!activeConversation) { setConversations((current) => [conversation, ...current]); setActiveConversationId(conversationId); }
      setConversations((current) => current.map((item) => item.id === conversationId ? { ...item, title: item.messages.length ? item.title : question.slice(0, 44), updatedAt: "Just now", messages: [...item.messages, userMessage] } : item));
      setChatInput(""); setSending(true);
      setTimeout(() => {
        const answer: Message = {
          id: makeId("answer"), role: "assistant", createdAt: timeLabel(),
          content: "Your question is saved in this chat. Live AI and document analysis are not connected yet, so I can’t answer from your files in this version.",
          sources: [],
        };
        const selectedDocuments = documents.filter((doc) => selectedDocumentIds.includes(doc.id));
        const demoAnswer = getDemoResponse(question, selectedDocuments);
        const response: Message = {
          ...answer,
          ...(demoAnswer ?? {
            content: "This is a simulated response for the frontend preview, not an answer generated by a live AI model. Try one of the suggested questions to see a prepared example with sample source references.",
          }),
          sources: demoAnswer?.sources.filter((source) => selectedDocuments.some((doc) => doc.name === source.documentName)) ?? [],
        };
        setConversations((current) => current.map((item) => item.id === conversationId ? { ...item, updatedAt: "Just now", messages: [...item.messages, response] } : item));
        setSending(false);
      }, 700);
    });
  };

  const runRagDevelopmentCheck = async () => {
    if (!isAuthenticated || ragTestLoading) return;
    setRagTestLoading(true);
    setRagTestResult(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session expired. Sign in again and retry.");
      const result = await queryRag(token, "What was my job role at Wabbit India?");
      setRagTestResult({ status: result.status, payload: result.payload });
    } catch (error) {
      setRagTestResult({
        status: 0,
        payload: null,
        error: error instanceof Error ? error.message : "Could not complete the retrieval request.",
      });
    } finally {
      setRagTestLoading(false);
    }
  };

  const openChat = (conversationId: string) => {
    setActiveConversationId(conversationId);
    choosePage("chat");
  };

  const startChatWithQuestion = (question: string) => {
    requireAuth(() => {
      const conversation: Conversation = { id: makeId("chat"), title: question.slice(0, 44), updatedAt: "Just now", messages: [] };
      setConversations((current) => [conversation, ...current]);
      setActiveConversationId(conversation.id);
      setChatInput(question);
      choosePage("chat");
      setTimeout(() => chatInputRef.current?.focus(), 100);
    });
  };

  const openPreview = (doc: StudyDocument, pageNumber = 1, snippet = doc.excerpt) => setPreview({ documentName: doc.name, page: pageNumber, snippet, type: doc.type });
  const openPdfPreview = async (doc: StudyDocument) => {
    setPdfPreview({ documentId: doc.id, fileName: doc.name, mimeType: doc.mimeType ?? "application/pdf", url: null, error: null });
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session expired. Sign in again and retry.");
      const url = await getDocumentPreviewUrl(token, doc.id);
      setPdfPreview((current) => current?.documentId === doc.id ? { ...current, url } : current);
    } catch (error) {
      setPdfPreview((current) => current?.documentId === doc.id
        ? { ...current, error: error instanceof Error ? error.message : "Could not open this PDF." }
        : current);
    }
  };
  const downloadDocument = async (doc: StudyDocument) => {
    const newTab = window.open("about:blank", "_blank");
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session expired. Sign in again and retry.");
      const url = await getDocumentDownloadUrl(token, doc.id);
      if (newTab) {
        newTab.opener = null;
        newTab.location.replace(url);
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.click();
      }
    } catch (error) {
      newTab?.close();
      showToast(error instanceof Error ? error.message : "Could not download this PDF.");
    }
  };
  const openSource = (source: SourceReference) => {
    const doc = documents.find((item) => item.name === source.documentName);
    if (doc) openPreview(doc, source.page, source.snippet || doc.excerpt);
    else showToast("This demo citation is from a sample document.");
  };

  const saveAnswer = (question: string, message: Message, conversationId: string) => requireAuth(() => {
    if (savedAnswers.some((answer) => answer.id === message.id)) { showToast("This answer is already saved."); return; }
    setSavedAnswers((current) => [{ id: message.id, question, answer: message.content, sources: message.sources, savedAt: todayLabel(), conversationId }, ...current]);
    showToast("Answer saved to your collection.");
  });

  const removeSaved = (id: string) => requireAuth(() => { setSavedAnswers((current) => current.filter((answer) => answer.id !== id)); showToast("Saved answer removed."); });

  const copyAnswer = async (content: string) => {
    if (!isAuthenticated) { setLoginPromptOpen(true); return; }
    try { await navigator.clipboard.writeText(content.replace(/\*\*/g, "")); showToast("Answer copied to clipboard."); }
    catch { showToast("Clipboard access is unavailable in this browser."); }
  };

  const removeDocument = async () => {
    if (!deleteDoc) return;
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session expired. Sign in again and retry.");
      await deleteDocumentRequest(token, deleteDoc.id);
      setDocuments((current) => current.filter((item) => item.id !== deleteDoc.id));
      setSelectedDocumentIds((current) => current.filter((id) => id !== deleteDoc.id));
      setStorageUsage((current) => {
        const totalStorageBytes = Math.max(0, current.totalStorageBytes - deleteDoc.fileSize);
        return {
          totalDocuments: Math.max(0, current.totalDocuments - 1),
          totalStorageBytes,
          totalStorageMegabytes: Number((totalStorageBytes / (1024 * 1024)).toFixed(2)),
        };
      });
      showToast(`${deleteDoc.name} deleted.`);
      setDeleteDoc(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not delete this PDF.");
      try {
        await refreshDocuments();
      } catch (refreshError) {
        setDocumentError(refreshError instanceof Error ? refreshError.message : "Could not refresh document deletion status.");
      }
    }
  };

  const setFeedback = (messageId: string, feedback: "up" | "down") => requireAuth(() => {
    setConversations((current) => current.map((conversation) => conversation.id !== activeConversationId ? conversation : { ...conversation, messages: conversation.messages.map((message) => message.id === messageId ? { ...message, feedback: message.feedback === feedback ? undefined : feedback } : message) }));
    showToast("Thanks for your feedback.");
  });

  const updateSearchResults = (event: FormEvent) => {
    event.preventDefault();
    requireAuth(() => { setSearchSubmitted(true); saveSearch(searchQuery); });
  };

  const clearCurrentConversation = () => {
    if (!activeConversation) return;
    setConversations((current) => current.map((conversation) => conversation.id === activeConversation.id ? { ...conversation, title: "New study conversation", updatedAt: "Just now", messages: [] } : conversation));
    showToast("Current conversation cleared.");
  };

  const toggleDocumentSelection = (id: string) => {
    setSelectedDocumentIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const pageTitles: Record<PageId, string> = { overview: "My Study Space", documents: "My Documents", chat: "AI Chat", search: "Search & Explore", saved: "Saved Answers", history: "Chat History", profile: "Profile", settings: "Settings" };
  const userInitials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST";
  const sideBar = <aside className={`workspace-sidebar flex h-full shrink-0 flex-col border-r border-[#ebe8e2] bg-white transition-[width] duration-200 ${collapsed ? "w-[76px]" : "w-[252px]"}`}>
    <div className={`flex h-[72px] items-center border-b border-[#ebe8e2] ${collapsed ? "justify-center px-3" : "gap-3 px-5"}`}>
      <Link href="/" aria-label="Back to SyllabusGPT home" className={`flex items-center ${collapsed ? "justify-center" : "gap-3"}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#82420f] text-white"><GraduationCap className="h-5 w-5" /></span>
      {!collapsed && <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">Syllabus<span className="text-violet-600">GPT</span></span>}
      </Link>
      {mobileNavOpen && <button className="ml-auto rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setMobileNavOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>}
    </div>
    {!collapsed && <div className="px-5 pb-3 pt-5 text-xs font-bold tracking-[0.16em] text-slate-400">STUDY SPACE</div>}
    <nav className={`flex-1 space-y-1 overflow-y-auto ${collapsed ? "px-2 py-4" : "px-3"}`} aria-label="Study workspace">
      {navigation.map((item) => <div key={item.id}>
        {item.section && !collapsed && <p className={`px-3 pb-2 text-xs font-bold tracking-[0.16em] text-slate-400 ${item.id === "overview" ? "pt-0" : "pt-6"}`}>{item.section}</p>}
        <button title={collapsed ? item.label : undefined} aria-current={page === item.id ? "page" : undefined} onClick={() => choosePage(item.id)} className={`group flex w-full cursor-pointer items-center rounded-lg py-2.5 text-left text-[13px] font-semibold transition-colors duration-150 ${collapsed ? "justify-center px-2" : "gap-3 px-3"} ${page === item.id ? "bg-[#82420f] text-white" : "text-slate-600 hover:bg-[#fff6e3] hover:text-[#6f370c]"}`}>
        <item.icon className={`h-[18px] w-[18px] shrink-0 ${page === item.id ? "text-white" : "text-slate-400 group-hover:text-violet-600"}`} />
          {!collapsed && <span>{item.label}</span>}
          {!collapsed && item.id === "saved" && savedAnswers.length > 0 && <span className="ml-auto rounded-md bg-slate-800 px-1.5 py-0.5 text-xs text-slate-300">{savedAnswers.length}</span>}
        </button>
      </div>)}
    </nav>
  </aside>;

  return <div className="study-dashboard flex h-dvh flex-col bg-white text-slate-900" data-theme={preferences.theme}>
    <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" multiple className="hidden" onChange={(event) => { if (event.target.files) handleFiles(event.target.files); event.target.value = ""; }} />
    <div className="flex min-h-0 flex-1">
      <div className="sticky top-0 hidden h-full shrink-0 lg:block">{sideBar}</div>
      {mobileNavOpen && <div className="fixed inset-0 z-[80] bg-slate-950/30 lg:hidden" onClick={() => setMobileNavOpen(false)}><div className="h-full w-[280px] max-w-[85vw]" onClick={(event) => event.stopPropagation()}>{sideBar}</div></div>}

      <div className="workspace-shell m-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#ebe8e2] bg-white">
        <header className="sticky top-0 z-40 flex h-[72px] shrink-0 items-center gap-3 border-b border-[#ebe8e2] bg-white px-4 sm:px-6 xl:px-8">
          <button className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
          <button className="hidden rounded-xl p-2 text-slate-500 hover:bg-slate-100 lg:block" title="Collapse sidebar" onClick={() => setCollapsed((value) => !value)}>{collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}</button>
          <div className="min-w-[130px]">
            <h1 className="font-display text-base font-bold text-slate-900 sm:text-lg">{pageTitles[page]}</h1>
            <p className="hidden text-[13px] text-slate-500 sm:block">{page === "chat" ? "Ask questions about your study materials" : "Your personal study workspace"}</p>
          </div>
          {page === "chat" && <button onClick={beginNewConversation} className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-[#ead9b5] px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-[#c88d36] hover:bg-[#fff1cc] hover:text-[#5d2d07]" aria-label="Start a new chat"><Plus className="h-4 w-4" /><span className="hidden sm:inline">New chat</span></button>}
          <form onSubmit={submitGlobalSearch} className={`${page === "chat" ? "ml-0" : "ml-auto"} hidden w-full max-w-[320px] md:block`}>
            <label className="relative block">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} placeholder="Search your study library..." aria-label="Search your study library" className="w-full rounded-lg border border-[#ebe8e2] bg-white py-2.5 pl-10 pr-16 text-xs text-slate-700 outline-none transition focus:border-[#c69a55] focus:bg-white focus:ring-2 focus:ring-amber-900/10" />
              <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-[#ead9b5] bg-[#fffdf7] px-1.5 py-0.5 text-xs font-semibold text-slate-400">ENTER</kbd>
            </label>
          </form>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div className="relative">
              <button onClick={() => { setNotifyOpen((value) => !value); setProfileOpen(false); }} aria-label="Notifications" className="relative rounded-lg border border-[#ead9b5] p-2.5 text-slate-500 hover:bg-[#fff1cc]"><Bell className="h-4 w-4" /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-violet-500 ring-2 ring-white" /></button>
              {notifyOpen && <div className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"><p className="text-sm font-bold text-slate-800">You’re all caught up</p><p className="mt-1 text-xs leading-5 text-slate-500">New uploads and study reminders will appear here.</p></div>}
            </div>
            <div className="relative">
              <button onClick={() => { setProfileOpen((value) => !value); setNotifyOpen(false); }} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#ead9b5] bg-[#fffdf7] py-1.5 pl-1.5 pr-2.5 hover:bg-[#fff1cc]" aria-expanded={profileOpen}>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#82420f] text-[13px] font-bold text-white">{userInitials}</span>
                <span className="hidden text-left sm:block"><span className="block max-w-[90px] truncate text-[13px] font-bold text-slate-700">{user?.name ?? "Guest student"}</span><span className="block text-xs text-slate-400">{user ? "Student account" : "Preview mode"}</span></span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              {profileOpen && <div className="absolute right-0 top-12 z-50 w-52 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                {isAuthenticated && <button onClick={() => { setProfileOpen(false); openUserProfile(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"><UserRound className="h-4 w-4" /> Manage account</button>}
                <button onClick={() => { choosePage("settings"); setProfileOpen(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"><Settings2 className="h-4 w-4" /> Settings</button>
                {isAuthenticated ? <button onClick={handleSignOut} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50"><LogOut className="h-4 w-4" /> Sign out</button> : <Link href="/login" className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50"><LockKeyhole className="h-4 w-4" /> Sign in to workspace</Link>}
              </div>}
            </div>
          </div>
        </header>

        <main className={`mx-auto w-full ${page === "chat" ? "flex min-h-0 max-w-[1640px] flex-1 flex-col overflow-hidden px-3 sm:px-5 xl:px-7" : "min-h-0 max-w-[1440px] flex-1 overflow-y-auto px-4 py-7 sm:px-6 sm:py-8 xl:px-9"}`}>
          {page === "overview" && <OverviewPage userName={user?.name} documents={documents} conversations={conversations} activeConversation={activeConversation} messages={messages} chatInput={chatInput} isAuthenticated={isAuthenticated} sending={sending} onNavigate={choosePage} onUpload={() => requireAuth(() => fileInput.current?.click())} onDrop={handleDrop} onDragOver={(event) => { if (isAuthenticated) { event.preventDefault(); setFileDrag(true); } }} onDragLeave={() => setFileDrag(false)} fileDragging={fileDrag} onChatInput={setChatInput} onSend={sendMessage} onQuickAsk={(question) => requireAuth(() => { setChatInput(question); setTimeout(() => chatInputRef.current?.focus(), 0); })} onAskDocument={(doc) => requireAuth(() => { setChatInput(`Summarize the key exam topics from ${doc.name}.`); setTimeout(() => chatInputRef.current?.focus(), 0); })} onSource={openSource} onOpenDoc={openPdfPreview} onOpenChat={openChat} onRequireAuth={() => setLoginPromptOpen(true)} />}

          {page === "documents" && <DocumentsPage documents={filteredDocuments} allDocuments={documents} storageUsage={storageUsage} query={docQuery} onQuery={setDocQuery} activeType={docType} onType={setDocType} sort={docSort} onSort={setDocSort} view={docView} onView={setDocView} compact={preferences.compactCards} onUpload={() => requireAuth(() => fileInput.current?.click())} onDrop={handleDrop} onDragOver={(event) => { if (isAuthenticated) { event.preventDefault(); setFileDrag(true); } }} onDragLeave={() => setFileDrag(false)} dragging={fileDrag} onPreview={openPdfPreview} onDownload={downloadDocument} onDelete={(doc) => setDeleteDoc(doc)} onReset={() => { setDocQuery(""); setDocType("All"); }} uploads={uploadQueue} maxFileSizeBytes={uploadMaxFileSize} uploadLimitError={uploadLimitError} onRemoveUpload={removeQueuedFile} onStartUploads={uploadQueuedFiles} loading={documentsLoading} error={documentError} onRetry={() => { setDocumentsLoading(true); void refreshDocuments().catch((error: unknown) => setDocumentError(error instanceof Error ? error.message : "Could not load your documents.")).finally(() => setDocumentsLoading(false)); }} />}

          {page === "chat" && <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            {process.env.NODE_ENV === "development" && isAuthenticated && <section className="max-h-[34%] shrink-0 overflow-y-auto rounded-lg border border-[#ebe8e2] bg-white p-3" aria-labelledby="rag-dev-check-title">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="rag-dev-check-title" className="text-sm font-bold text-slate-800">Development: live retrieval check</h2>
                  <p className="mt-1 text-xs text-slate-500">Queries your own uploaded documents using your active sign-in. The session token stays in memory and is never logged.</p>
                </div>
                <button type="button" onClick={runRagDevelopmentCheck} disabled={ragTestLoading} className="rounded-lg bg-[#82420f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6f370c] disabled:cursor-wait disabled:opacity-60">
                  {ragTestLoading ? "Searching…" : "Run Wabbit.pdf retrieval test"}
                </button>
              </div>
              {ragTestResult && <div className="mt-4 rounded-xl border border-amber-200 bg-white p-4" aria-live="polite">
                <p className="text-xs font-semibold text-slate-700">HTTP status: {ragTestResult.status || "Request failed before a response"}</p>
                {ragTestResult.error && <p className="mt-2 text-sm text-rose-700">{ragTestResult.error}</p>}
                {ragTestResult.payload && <>
                  <p className="mt-1 text-xs text-slate-600">Retrieved chunks: {ragTestResult.payload.retrieval?.totalResults ?? 0}</p>
                  {ragTestResult.payload.error && <p className="mt-2 text-sm text-rose-700">{ragTestResult.payload.error}</p>}
                  {ragTestResult.payload.message && <p className="mt-2 text-sm text-slate-600">{ragTestResult.payload.message}</p>}
                  {ragTestResult.payload.retrieval?.chunks.map((chunk, index) => <article key={`${chunk.documentId}:${chunk.chunkIndex}:${index}`} className="mt-3 rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-700">{chunk.fileName} · Chunk {chunk.chunkIndex} · Similarity {chunk.score}</p>
                    <p className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-sm leading-6 text-slate-800">{chunk.text}</p>
                  </article>)}
                </>}
              </div>}
            </section>}
            <div className="flex min-h-0 min-w-0 flex-1 gap-5">
              <ChatPage activeConversation={activeConversation} messages={messages} input={chatInput} onInput={setChatInput} onSend={sendMessage} onClear={clearCurrentConversation} onSave={saveAnswer} onCopy={copyAnswer} onFeedback={setFeedback} onSource={openSource} onSuggested={startChatWithQuestion} onToggleDocuments={() => setContextDrawerOpen(true)} selectedDocumentCount={selectedDocumentIds.length} showCitations={preferences.showCitations} sending={sending} inputRef={chatInputRef} isAuthenticated={isAuthenticated} onRequireAuth={() => setLoginPromptOpen(true)} />
              {messages.length > 0 && <div className="hidden max-h-full w-[302px] shrink-0 overflow-y-auto xl:block">
              <DocumentContextPanel documents={documents} conversations={conversations} selectedDocumentIds={selectedDocumentIds} onToggleDocument={toggleDocumentSelection} onUpload={() => requireAuth(() => fileInput.current?.click())} onOpenConversation={openChat} />
              </div>}
            </div>
          </div>}

          {page === "search" && <SearchPage query={searchQuery} onQuery={setSearchQuery} submitted={searchSubmitted} results={allSearchResults} recentSearches={recentSearches} onSearch={updateSearchResults} onRecent={(term) => { setSearchQuery(term); setSearchSubmitted(true); }} onPreview={(doc, pageNo, snippet) => openPreview(doc, pageNo, snippet)} />}

          {page === "saved" && <SavedPage answers={savedAnswers} onRemove={removeSaved} onOpen={openChat} onSource={openSource} onBrowse={() => choosePage("chat")} />}

          {page === "history" && <HistoryPage conversations={conversations} query={historyQuery} onQuery={setHistoryQuery} onOpen={openChat} onNew={beginNewConversation} onDelete={(id) => requireAuth(() => { setConversations((current) => current.filter((chat) => chat.id !== id)); if (activeConversationId === id) setActiveConversationId(conversations.find((chat) => chat.id !== id)?.id ?? ""); showToast("Conversation deleted."); })} />}

          {page === "profile" && <ProfilePage user={user} initials={userInitials} onEdit={openUserProfile} onSignOut={handleSignOut} />}

          {page === "settings" && <SettingsPage user={user} preferences={preferences} onChange={(next) => requireAuth(() => setPreferences((current) => ({ ...current, ...next })))} onToast={showToast} onSignOut={handleSignOut} onEditProfile={openUserProfile} />}
        </main>
      </div>
    </div>

    {contextDrawerOpen && <div className="fixed inset-0 z-[90] bg-slate-950/35 backdrop-blur-[2px] xl:hidden" onClick={() => setContextDrawerOpen(false)}>
      <aside className="ml-auto h-full w-[min(92vw,380px)] overflow-y-auto bg-[#fffefa] p-3 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-2 flex justify-end"><button type="button" aria-label="Close documents panel" onClick={() => setContextDrawerOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button></div>
        <DocumentContextPanel documents={documents} conversations={conversations} selectedDocumentIds={selectedDocumentIds} onToggleDocument={toggleDocumentSelection} onUpload={() => requireAuth(() => fileInput.current?.click())} onOpenConversation={openChat} />
      </aside>
    </div>}

    {toast && <div role="status" className="fixed bottom-5 left-1/2 z-[150] flex -translate-x-1/2 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl"><Check className="h-4 w-4 text-emerald-400" />{toast}</div>}
    {preview && <SourcePreviewModal previewItem={preview} onClose={() => setPreview(null)} onAskAbout={(name) => { setPreview(null); startChatWithQuestion(`Summarize the key exam topics from ${name}.`); }} />}
    {pdfPreview && <PdfPreviewModal fileName={pdfPreview.fileName} mimeType={pdfPreview.mimeType} url={pdfPreview.url} error={pdfPreview.error} onClose={() => setPdfPreview(null)} onDownload={() => { const doc = documents.find((item) => item.id === pdfPreview.documentId); if (doc) void downloadDocument(doc); }} />}
    {deleteDoc && <AppModal title={deleteDoc.type === "Image" ? "Delete image" : "Delete PDF"} onClose={() => setDeleteDoc(null)} width="max-w-md"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600"><Trash2 className="h-5 w-5" /></span><h2 className="mt-4 font-display text-xl font-bold text-slate-900">Delete this {deleteDoc.type === "Image" ? "image" : "PDF"}?</h2><p className="mt-2 text-sm leading-6 text-slate-500">“{deleteDoc.name}” will be deleted from your library and private storage. This cannot be undone.</p><div className="mt-6 flex justify-end gap-2"><AppButton onClick={() => setDeleteDoc(null)}>Cancel</AppButton><AppButton onClick={() => void removeDocument()} variant="danger">Delete {deleteDoc.type === "Image" ? "image" : "PDF"}</AppButton></div></AppModal>}
    {loginPromptOpen && <AppModal title="Sign in to continue" onClose={() => setLoginPromptOpen(false)} width="max-w-md"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><LockKeyhole className="h-5 w-5" /></span><h2 className="mt-4 font-display text-xl font-bold text-slate-900">Sign in to continue studying</h2><p className="mt-2 text-sm leading-6 text-slate-500">Explore the sample workspace freely. Create an account to upload files, ask study questions, and save your work.</p><div className="mt-6 grid grid-cols-2 gap-3"><Link href="/login" className="flex items-center justify-center rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign in</Link><Link href="/login?mode=register" className="flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700">Create account</Link></div></AppModal>}
    {!isAuthenticated && <div className="fixed bottom-4 right-4 z-30 hidden rounded-xl border border-indigo-100 bg-white/95 px-3 py-2 text-[13px] font-semibold text-slate-500 shadow-sm sm:block">Preview mode <span className="mx-1 text-slate-300">·</span><Link href="/login" className="text-indigo-600 hover:text-indigo-800">Sign in</Link></div>}
  </div>;
}

function OverviewPage({ userName, documents, conversations, activeConversation, messages, chatInput, isAuthenticated, sending, onNavigate, onUpload, onDrop, onDragOver, onDragLeave, fileDragging, onChatInput, onSend, onQuickAsk, onAskDocument, onSource, onOpenDoc, onOpenChat, onRequireAuth }: { userName?: string; documents: StudyDocument[]; conversations: Conversation[]; activeConversation?: Conversation; messages: Message[]; chatInput: string; isAuthenticated: boolean; sending: boolean; onNavigate: (page: PageId) => void; onUpload: () => void; onDrop: (event: DragEvent<HTMLDivElement>) => void; onDragOver: (event: DragEvent<HTMLDivElement>) => void; onDragLeave: () => void; fileDragging: boolean; onChatInput: (value: string) => void; onSend: (event: FormEvent) => void; onQuickAsk: (question: string) => void; onAskDocument: (doc: StudyDocument) => void; onSource: (source: SourceReference) => void; onOpenDoc: (doc: StudyDocument) => void; onOpenChat: (id: string) => void; onRequireAuth: () => void }) {
  const recentDocs = documents.slice(0, 4);
  return <div className="animate-fade-slide">
    <div className="mb-7 flex flex-col justify-between gap-4 rounded-[26px] border border-indigo-100 bg-gradient-to-r from-white via-indigo-50/70 to-blue-50/80 p-6 shadow-sm sm:flex-row sm:items-center sm:p-8">
      <div><div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-white/80 px-2.5 py-1 text-xs font-bold text-indigo-700"><Sparkles className="h-3 w-3" /> YOUR STUDY SPACE</div><h2 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl">{userName ? `Welcome back, ${userName.split(" ")[0]}` : "Your Personal Study Space"}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">Everything you need to understand, organize and explore your study materials.</p></div>
      <div className="flex shrink-0 gap-2"><AppButton onClick={() => onNavigate("chat")}><MessageSquareText className="h-4 w-4" /> Ask AI</AppButton><AppButton variant="primary" onClick={onUpload}><Upload className="h-4 w-4" /> Quick upload</AppButton></div>
    </div>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard icon={FileText} label="Study documents" value={documents.length.toString()} note="Across your study library" color="indigo" onClick={() => onNavigate("documents")} />
    </div>

    <IntegratedStudyPanel documents={documents} messages={messages} activeConversation={activeConversation} chatInput={chatInput} isAuthenticated={isAuthenticated} sending={sending} onUpload={onUpload} onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave} fileDragging={fileDragging} onChatInput={onChatInput} onSend={onSend} onQuickAsk={onQuickAsk} onAskDocument={onAskDocument} onSource={onSource} onOpenDoc={onOpenDoc} onNavigate={onNavigate} onOpenChat={() => onNavigate("chat")} onRequireAuth={onRequireAuth} />

    <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,.8fr)]">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-start justify-between gap-3"><div><h3 className="font-display text-base font-bold text-slate-900">Pick up where you left off</h3><p className="mt-1 text-xs text-slate-500">Your recent study materials</p></div><button onClick={() => onNavigate("documents")} className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800">All documents <ArrowRight className="h-3.5 w-3.5" /></button></div>
        <div className="mt-5 divide-y divide-slate-100">{recentDocs.length ? recentDocs.map((doc) => <button key={doc.id} onClick={() => onOpenDoc(doc)} className="flex w-full cursor-pointer items-center gap-3 py-3 text-left hover:bg-slate-50/70"><DocumentGlyph type={doc.type} /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-slate-800">{doc.name}</span><span className="mt-1 block text-xs text-slate-400">{doc.category} <span className="mx-1">·</span> {doc.size} <span className="mx-1">·</span> {friendlyDate(doc.uploadDate)}</span></span><StatusPill status={doc.status} /><ChevronRight className="h-4 w-4 text-slate-300" /></button>) : <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">No documents yet. Upload a file to start your library.</p>}</div>
      </section>
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-start justify-between"><div><h3 className="font-display text-base font-bold text-slate-900">Quick ask</h3><p className="mt-1 text-xs text-slate-500">Choose a question to start studying</p></div><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Sparkles className="h-4 w-4" /></span></div>
        <div className="mt-4 space-y-2">{suggestedQuestions.slice(0, 3).map((question) => <button key={question} onClick={() => onQuickAsk(question)} className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-left text-xs font-medium text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700"><span>{question}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-indigo-500" /></button>)}</div>
        <div className="mt-5 rounded-xl bg-indigo-50/70 px-3.5 py-3 text-xs leading-5 text-indigo-800"><span className="font-bold">Study prompts:</span> choose one to start a chat. Live AI answers and file analysis are not connected yet.</div>
      </section>
    </div>

    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center justify-between"><div><h3 className="font-display text-base font-bold text-slate-900">Recent conversations</h3><p className="mt-1 text-xs text-slate-500">Continue a study session</p></div><button onClick={() => onNavigate("history")} className="text-xs font-bold text-indigo-600 hover:underline">View history</button></div>
        <div className="mt-4 space-y-2">{conversations.length ? conversations.slice(0, 3).map((conversation) => <button key={conversation.id} onClick={() => onOpenChat(conversation.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-3 text-left transition hover:bg-slate-50"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><MessageSquare className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-slate-800">{conversation.title}</span><span className="mt-1 block truncate text-xs text-slate-400">{conversation.messages.at(-1)?.content.replace(/\*\*/g, "") ?? "No messages yet"}</span></span><span className="text-xs text-slate-400">{conversation.updatedAt}</span></button>) : <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">No study conversations yet. Ask your first question in Study Chat.</p>}</div>
      </section>
      <section className="flex flex-col justify-between rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-600 to-blue-700 p-5 text-white shadow-sm sm:p-6"><div><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><BookOpenCheck className="h-5 w-5" /></span><h3 className="mt-4 font-display text-lg font-bold">Build a study habit that sticks</h3><p className="mt-2 max-w-md text-xs leading-5 text-indigo-100">Bring your notes and past papers together. Search a topic, find its source, and ask a focused question.</p></div><button onClick={() => onNavigate("documents")} className="mt-5 inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50">Explore your library <ArrowRight className="h-3.5 w-3.5" /></button></section>
    </div>
  </div>;
}

function IntegratedStudyPanel({ documents, messages, activeConversation, chatInput, isAuthenticated, sending, onUpload, onDrop, onDragOver, onDragLeave, fileDragging, onChatInput, onSend, onQuickAsk, onAskDocument, onSource, onOpenDoc, onNavigate, onOpenChat, onRequireAuth }: { documents: StudyDocument[]; messages: Message[]; activeConversation?: Conversation; chatInput: string; isAuthenticated: boolean; sending: boolean; onUpload: () => void; onDrop: (event: DragEvent<HTMLDivElement>) => void; onDragOver: (event: DragEvent<HTMLDivElement>) => void; onDragLeave: () => void; fileDragging: boolean; onChatInput: (value: string) => void; onSend: (event: FormEvent) => void; onQuickAsk: (question: string) => void; onAskDocument: (doc: StudyDocument) => void; onSource: (source: SourceReference) => void; onOpenDoc: (doc: StudyDocument) => void; onNavigate: (page: PageId) => void; onOpenChat: () => void; onRequireAuth: () => void }) {
  const recentMessages = messages.slice(-4);
  return <section className="my-6 overflow-hidden rounded-[26px] border border-slate-200/80 bg-white shadow-md shadow-indigo-950/[0.035]">
    <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
      <div><p className="text-xs font-bold tracking-[.18em] text-indigo-600 uppercase">Your study desk</p><h3 className="mt-1 font-display text-base font-extrabold text-slate-900">Add a file. Ask it anything.</h3><p className="mt-1 text-xs text-slate-500">Your library and study chat, together in one place.</p></div>
      <button onClick={onOpenChat} className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800">Open full chat history <ArrowRight className="h-3.5 w-3.5" /></button>
    </div>
    <div className="grid xl:grid-cols-[minmax(340px,.9fr)_minmax(0,1.1fr)]">
      <div className="border-b border-slate-100 p-5 sm:p-6 xl:border-b-0 xl:border-r">
        <div className="mb-3 flex items-center justify-between"><div><h4 className="text-xs font-bold text-slate-800">Your documents <span className="ml-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">{documents.length}</span></h4><p className="mt-1 text-xs text-slate-400">PDF, DOCX, or TXT · up to 25 MB</p></div><button onClick={() => onNavigate("documents")} className="cursor-pointer text-xs font-bold text-indigo-600 hover:underline">Manage all</button></div>
        <div onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave} className={`flex min-h-[116px] flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-4 text-center transition ${fileDragging ? "border-indigo-400 bg-indigo-50" : "border-indigo-200 bg-indigo-50/40"}`}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm"><Upload className="h-4 w-4" /></span>
          <p className="mt-2 text-xs font-bold text-slate-700">Drop files here to add them</p>
          <button onClick={onUpload} className="mt-1 cursor-pointer text-xs font-bold text-indigo-600 hover:underline">or browse your device</button>
        </div>
        <div className="mt-3 space-y-1.5">
          {documents.slice(0, 4).map((doc) => <div key={doc.id} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-slate-50"><button onClick={() => onOpenDoc(doc)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"><DocumentGlyph type={doc.type} className="h-4 w-4" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-slate-700">{doc.name}</span><span className="mt-0.5 block text-[13px] text-slate-400">{doc.size}</span></span></button><StatusPill status={doc.status} /><button title={`Ask about ${doc.name}`} onClick={() => onAskDocument(doc)} className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><MessageSquareText className="h-3.5 w-3.5" /></button></div>)}
          {documents.length === 0 && <p className="py-3 text-center text-xs text-slate-400">Your added documents will appear here.</p>}
        </div>
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] leading-4 text-amber-800">PDFs and their records are stored privately. File text is not extracted or analyzed.</p>
      </div>

      <div className="flex min-h-[430px] flex-col bg-[#fffefa]">
        <div className="flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3 sm:px-5"><div className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white"><Sparkles className="h-4 w-4" /></span><div><p className="text-xs font-bold text-slate-800">Study chat</p><p className="text-[13px] text-slate-400">{activeConversation?.title ?? "New question"}</p></div></div><span className="rounded-full bg-amber-50 px-2 py-1 text-[13px] font-bold text-amber-700">AI NOT CONNECTED</span></div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {recentMessages.length ? recentMessages.map((message) => <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>{message.role === "user" ? <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-indigo-600 px-3.5 py-2.5 text-xs leading-5 text-white">{message.content}</div> : <div className="w-full max-w-[560px] rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm"><ChatMessage message={{ id: message.id, role: "assistant", timestamp: message.createdAt, content: message.content, sources: message.sources }} onSelectSource={onSource} />{message.sources.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">{message.sources.slice(0, 2).map((source, index) => <button key={`${source.documentName}-${source.page}-${index}`} onClick={() => onSource(source)} className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-[13px] font-semibold text-indigo-700"><FileText className="h-2.5 w-2.5" />{source.documentName} · p.{source.page}</button>)}</div>}</div>}</div>) : <div className="flex h-full min-h-[190px] flex-col items-center justify-center text-center"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><MessageSquareText className="h-5 w-5" /></span><p className="mt-3 text-xs font-bold text-slate-800">What do you want to understand?</p><p className="mt-1 max-w-xs text-xs leading-4 text-slate-500">Start a conversation. Live AI and file analysis are not connected yet.</p></div>}
          {sending && <p className="text-xs text-slate-400">Saving your question…</p>}
          {!recentMessages.length && <div className="flex flex-wrap justify-center gap-1.5">{suggestedQuestions.slice(0, 3).map((question) => <button key={question} onClick={() => onQuickAsk(question)} className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] font-semibold text-slate-500 hover:border-indigo-200 hover:text-indigo-700">{question}</button>)}</div>}
        </div>
        <form onSubmit={onSend} className="border-t border-slate-100 bg-white p-3.5 sm:p-4"><div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-1.5 pl-3 focus-within:border-indigo-300 focus-within:bg-white"><input value={chatInput} onChange={(event) => onChatInput(event.target.value)} onFocus={() => { if (!isAuthenticated) onRequireAuth(); }} readOnly={!isAuthenticated} placeholder={isAuthenticated ? "Ask something about your files…" : "Sign in to ask about your files"} className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none placeholder:text-slate-400" /><button disabled={sending} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50" aria-label="Send question"><Send className="h-3.5 w-3.5" /></button></div><p className="mt-2 text-center text-[13px] text-slate-400">Your questions are saved in this browser. Live AI and document reading are not connected.</p></form>
      </div>
    </div>
  </section>;
}

function StatCard({ icon: Icon, label, value, note, color, onClick }: { icon: LucideIcon; label: string; value: string; note: string; color: string; onClick: () => void }) {
  const palette: Record<string, string> = { indigo: "bg-indigo-50 text-indigo-600", blue: "bg-blue-50 text-blue-600", violet: "bg-violet-50 text-violet-600", emerald: "bg-emerald-50 text-emerald-600" };
  return <button onClick={onClick} className="group cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"><span className="flex items-center justify-between"><span className={`flex h-10 w-10 items-center justify-center rounded-xl ${palette[color]}`}><Icon className="h-[18px] w-[18px]" /></span><ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" /></span><span className="mt-4 block text-[13px] font-semibold text-slate-500">{label}</span><span className="mt-1 block font-display text-2xl font-extrabold tracking-tight text-slate-900">{value}</span><span className="mt-1 block text-xs text-slate-400">{note}</span></button>;
}

function StatusPill({ status, deletionPending = false }: { status: string; deletionPending?: boolean }) {
  if (deletionPending) {
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />Deletion pending</span>;
  }
  const processed = status === "Processed" || status === "Ready";
  const uploaded = status === "Uploaded";
  const failed = status === "Failed";
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${processed ? "bg-emerald-50 text-emerald-700" : failed ? "bg-rose-50 text-rose-700" : uploaded ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}><span className={`h-1.5 w-1.5 rounded-full ${processed ? "bg-emerald-500" : failed ? "bg-rose-500" : uploaded ? "bg-blue-500" : "animate-pulse bg-amber-500"}`} />{status === "Ready" ? "Processed" : status}</span>;
}

function DocumentContextPanel({ documents, conversations, selectedDocumentIds, onToggleDocument, onUpload, onOpenConversation }: { documents: StudyDocument[]; conversations: Conversation[]; selectedDocumentIds: string[]; onToggleDocument: (id: string) => void; onUpload: () => void; onOpenConversation: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const pdfDocuments = documents.filter((doc) => doc.type === "PDF" && doc.name.toLowerCase().includes(query.trim().toLowerCase()));
  const recentConversations = conversations.slice(0, 3);

  return <aside className="space-y-4">
    <section className="overflow-hidden rounded-[20px] border border-violet-100 bg-white shadow-[0_10px_36px_-26px_rgba(54,34,120,.35)]">
      <div className="flex items-start justify-between gap-3 border-b border-violet-50 px-4 py-4">
        <div><h2 className="text-sm font-bold text-[#472106]">Your documents</h2><p className="mt-1 text-xs text-slate-400">Choose PDFs for this study chat</p></div>
        <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-700">{selectedDocumentIds.length} selected</span>
      </div>
      <div className="p-3.5">
        <label className="relative block">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search PDF documents" placeholder="Search documents" className="w-full rounded-xl border border-slate-200 bg-[#fffefa] py-2.5 pl-9 pr-3 text-xs outline-none transition focus:border-violet-300 focus:bg-white" />
        </label>
        <div className="mt-2 max-h-[250px] space-y-1 overflow-y-auto pr-1">
          {pdfDocuments.map((doc) => {
            const checked = selectedDocumentIds.includes(doc.id);
            return <label key={doc.id} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${checked ? "border-blue-200 bg-blue-50/60" : "border-transparent hover:border-slate-100 hover:bg-slate-50"}`}>
              <input type="checkbox" checked={checked} onChange={() => onToggleDocument(doc.id)} className="mt-1 h-4 w-4 shrink-0 accent-blue-600" />
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><FileText className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-semibold text-slate-700" title={doc.name}>{doc.name}</span>
                <span className="mt-1 block text-[10px] text-slate-400">{doc.size}</span>
              </span>
            </label>;
          })}
          {pdfDocuments.length === 0 && <p className="px-2 py-5 text-center text-xs text-slate-400">No matching PDFs found.</p>}
        </div>
        <button type="button" onClick={onUpload} className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#82420f] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#6f370c]">
          <Upload className="h-3.5 w-3.5" /> Upload Documents
        </button>
        <p className="mt-2 text-center text-[10px] text-slate-400">Selections are saved in this browser.</p>
      </div>
    </section>

    <section className="rounded-[20px] border border-violet-100 bg-white p-4 shadow-[0_10px_36px_-26px_rgba(54,34,120,.35)]">
      <div className="flex items-center justify-between">
        <div><h2 className="text-sm font-bold text-[#472106]">Chat history</h2><p className="mt-1 text-xs text-slate-400">Pick up where you left off</p></div>
        <History className="h-4 w-4 text-violet-500" />
      </div>
      <div className="mt-3 space-y-1">
        {recentConversations.map((conversation) => <button key={conversation.id} type="button" onClick={() => onOpenConversation(conversation.id)} className="w-full cursor-pointer rounded-xl p-2.5 text-left transition hover:bg-violet-50/70">
          <span className="block truncate text-[11px] font-semibold text-slate-700">{conversation.title}</span>
          <span className="mt-1 block truncate text-[10px] text-slate-400">{conversation.messages.at(-1)?.content.replace(/\*\*/g, "") ?? "New conversation"} · {conversation.updatedAt}</span>
        </button>)}
        {recentConversations.length === 0 && <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-400">Your recent chats will appear here.</p>}
      </div>
      <button type="button" onClick={() => conversations[0] && onOpenConversation(conversations[0].id)} disabled={!conversations.length} className="mt-2 w-full cursor-pointer rounded-lg py-2 text-xs font-bold text-violet-700 transition hover:bg-violet-50 disabled:cursor-default disabled:text-slate-300">View recent conversation</button>
    </section>
  </aside>;
}

function DocumentsPage({ documents, allDocuments, storageUsage, query, onQuery, activeType, onType, sort, onSort, view, onView, compact, onUpload, onDrop, onDragOver, onDragLeave, dragging, onPreview, onDownload, onDelete, onReset, uploads, maxFileSizeBytes, uploadLimitError, onRemoveUpload, onStartUploads, loading, error, onRetry }: { documents: StudyDocument[]; allDocuments: StudyDocument[]; storageUsage: ApiStorageUsage; query: string; onQuery: (value: string) => void; activeType: "All" | DocumentType; onType: (value: "All" | DocumentType) => void; sort: string; onSort: (value: string) => void; view: "grid" | "list"; onView: (value: "grid" | "list") => void; compact: boolean; onUpload: () => void; onDrop: (event: DragEvent<HTMLDivElement>) => void; onDragOver: (event: DragEvent<HTMLDivElement>) => void; onDragLeave: () => void; dragging: boolean; onPreview: (doc: StudyDocument) => void; onDownload: (doc: StudyDocument) => void; onDelete: (doc: StudyDocument) => void; onReset: () => void; uploads: UploadItem[]; maxFileSizeBytes: number; uploadLimitError: string; onRemoveUpload: (id: string) => void; onStartUploads: () => void; loading: boolean; error: string; onRetry: () => void }) {
  const pendingUploads = uploads.filter((item) => item.status === "queued" || (item.status === "failed" && !item.validationError)).length;
  const hasDocuments = allDocuments.length > 0;

  return <div className="animate-fade-slide"><PageHeading eyebrow="YOUR LIBRARY" title="My Documents" subtitle="Manage all your study materials in one place." action={<AppButton variant="primary" onClick={onUpload}><Plus className="h-4 w-4" /> Upload files</AppButton>} />
    <section className="mb-5 rounded-2xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold tracking-wide text-violet-700 uppercase">My Storage</p><p className="mt-1 text-xs text-slate-500">Based on your saved document records</p></div>
        <div className="flex gap-6"><div><p className="text-[11px] font-semibold text-slate-400">Files</p><p className="mt-1 text-lg font-bold text-slate-800">{storageUsage.totalDocuments}</p></div><div><p className="text-[11px] font-semibold text-slate-400">Storage used</p><p className="mt-1 text-lg font-bold text-slate-800">{prettyStorageSize(storageUsage.totalStorageBytes)}</p></div></div>
      </div>
      <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-400">This is the total file size recorded for your documents; it is not a live Cloudflare account usage report.</p>
    </section>
    <div onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave} className={`mb-5 flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition sm:flex-row sm:gap-5 sm:text-left ${dragging ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-slate-50"}`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-slate-600 shadow-sm"><CloudUpload className="h-6 w-6" /></span><div className="mt-3 sm:mt-0 sm:flex-1"><p className="text-sm font-bold text-slate-800">Drop your PDFs and images here</p><p className="mt-1 text-xs text-slate-500">{maxFileSizeBytes > 0 ? `PDF, PNG, JPG/JPEG, WEBP · Up to ${prettyStorageSize(maxFileSizeBytes)} per file. GIF and other formats are not supported.` : "PDF, PNG, JPG/JPEG, WEBP · The upload limit will be checked by the server. GIF and other formats are not supported."}</p>{uploadLimitError && <p role="status" className="mt-1 text-xs text-amber-700">{uploadLimitError}</p>}</div><AppButton onClick={onUpload} className="mt-3 sm:mt-0"><FolderOpen className="h-4 w-4" /> Browse files</AppButton>
    </div>
    {uploads.length > 0 && <section className="mb-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="Selected uploads">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-800">Selected files</h2><p className="mt-0.5 text-xs text-slate-400">Review the files before uploading.</p></div><button type="button" onClick={onStartUploads} disabled={pendingUploads === 0 || uploads.some((item) => item.status === "uploading")} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><Upload className="h-3.5 w-3.5" /> Upload {pendingUploads} file{pendingUploads === 1 ? "" : "s"}</button></div>
      <div className="space-y-2">{uploads.map((item) => <div key={item.id} className="rounded-xl border border-slate-100 px-3 py-2.5">
        <div className="flex items-center gap-3"><FileText className="h-4 w-4 shrink-0 text-rose-500" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700" title={item.file.name}>{item.file.name}</p><p className="mt-0.5 text-[11px] text-slate-400">{prettySize(item.file.size)} · {item.status === "queued" ? "Ready to upload" : item.status === "uploading" ? `Uploading ${item.progress}%` : item.status === "uploaded" ? "Uploaded" : "Upload failed"}</p></div><button type="button" onClick={() => onRemoveUpload(item.id)} disabled={item.status === "uploading"} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Remove ${item.file.name}`}><X className="h-4 w-4" /></button></div>
        {item.status === "uploading" && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-[width]" style={{ width: `${item.progress}%` }} /></div>}
        {item.error && <p role="alert" className="mt-1.5 text-xs text-rose-600">{item.error}</p>}
      </div>)}</div>
    </section>}
    <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm md:flex-row md:items-center">
      <label className="relative flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search document filenames..." className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs outline-none focus:border-indigo-300 focus:bg-white" /></label>
      <div className="flex flex-wrap items-center gap-2"><div className="flex items-center gap-1 rounded-xl bg-slate-50 p-1">{(["All", "PDF", "Image"] as const).map((type) => <button key={type} onClick={() => onType(type)} className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-bold transition ${activeType === type ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{type}</button>)}</div><label className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-500"><ArrowDownAZ className="h-3.5 w-3.5" /><select value={sort} onChange={(event) => onSort(event.target.value)} className="cursor-pointer bg-transparent outline-none"><option value="recent">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option></select></label><div className="flex rounded-xl border border-slate-200 p-1"><button title="Grid view" onClick={() => onView("grid")} className={`rounded-lg p-1.5 ${view === "grid" ? "bg-indigo-50 text-indigo-700" : "text-slate-400"}`}><Grid2X2 className="h-4 w-4" /></button><button title="List view" onClick={() => onView("list")} className={`rounded-lg p-1.5 ${view === "list" ? "bg-indigo-50 text-indigo-700" : "text-slate-400"}`}><List className="h-4 w-4" /></button></div></div>
    </div>
    {error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-8 text-center"><CircleAlert className="mx-auto h-6 w-6 text-rose-500" /><h3 className="mt-3 text-sm font-bold text-rose-800">Could not load your documents</h3><p className="mt-1 text-xs text-rose-700">{error}</p><AppButton onClick={onRetry} className="mt-4"><RotateCcw className="h-3.5 w-3.5" /> Retry</AppButton></div>
      : loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading documents">{[0, 1, 2].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}</div>
        : documents.length ? <div className={view === "grid" ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-3"}>{documents.map((doc) => <DocumentTile key={doc.id} doc={doc} list={view === "list"} compact={compact} onPreview={() => onPreview(doc)} onDownload={() => onDownload(doc)} onDelete={() => onDelete(doc)} />)}</div>
          : <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 text-slate-400"><FileSearch className="h-6 w-6" /></span><h3 className="mt-4 font-display font-bold text-slate-800">{hasDocuments ? "No documents match that search" : "No files uploaded yet"}</h3><p className="mt-1 text-xs text-slate-500">{hasDocuments ? "Try another filename or clear your filters." : "Upload a PDF or supported image to add it to your private document library."}</p>{hasDocuments ? <button onClick={onReset} className="mt-4 text-xs font-bold text-indigo-600 hover:underline">Clear filters</button> : <AppButton variant="primary" className="mt-4" onClick={onUpload}><Upload className="h-3.5 w-3.5" /> Upload files</AppButton>}</div>}
  </div>;
}

function DocumentTile({ doc, list, compact, onPreview, onDownload, onDelete }: { doc: StudyDocument; list: boolean; compact: boolean; onPreview: () => void; onDownload: () => void; onDelete: () => void }) {
  return <article className={`group rounded-2xl border border-slate-200/80 bg-white ${compact ? "p-3" : "p-4"} shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md ${list ? "flex flex-wrap items-center gap-4 sm:flex-nowrap" : ""}`}>
    <div className="flex min-w-0 flex-1 items-start gap-3"><DocumentGlyph type={doc.type} /><div className="min-w-0"><h3 className="truncate text-xs font-bold text-slate-800" title={doc.name}>{doc.name}</h3><p className="mt-1 truncate text-xs text-slate-400">{doc.type === "Image" ? "Image" : "PDF document"} · {friendlyDate(doc.uploadDate)}</p>{doc.storageAvailable === false && <p className="mt-1 text-[11px] font-semibold text-amber-700">Previous storage · migration needed</p>}</div></div>
    <div className={`mt-4 flex items-center justify-between border-t border-slate-100 pt-3 ${list ? "mt-0 flex-1 border-0 pt-0 sm:justify-end sm:gap-4" : ""}`}><div className="flex items-center gap-3"><StatusPill status={doc.status} deletionPending={doc.deletionStatus === "pending"} /><span className="text-xs text-slate-400">{doc.size}</span></div><div className="flex gap-1"><IconAction label={`Preview ${doc.type === "Image" ? "image" : "PDF"}`} onClick={onPreview} disabled={doc.storageAvailable === false || doc.deletionStatus === "pending"}><FileSearch className="h-4 w-4" /></IconAction><IconAction label={`Download ${doc.type === "Image" ? "image" : "PDF"}`} onClick={onDownload} disabled={doc.storageAvailable === false || doc.deletionStatus === "pending"}><Download className="h-4 w-4" /></IconAction><IconAction label={doc.deletionStatus === "pending" ? "Retry delete" : `Delete ${doc.type === "Image" ? "image" : "PDF"}`} onClick={onDelete} danger disabled={doc.storageAvailable === false}><Trash2 className="h-4 w-4" /></IconAction></div></div>
  </article>;
}

function IconAction({ label, children, onClick, danger = false, disabled = false }: { label: string; children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return <button type="button" title={disabled ? `${label} unavailable until storage migration` : label} aria-label={label} onClick={onClick} disabled={disabled} className={`cursor-pointer rounded-lg p-2 transition disabled:cursor-not-allowed disabled:opacity-40 ${danger ? "text-slate-400 hover:bg-rose-50 hover:text-rose-600" : "text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"}`}>{children}</button>;
}

function SearchPage({ query, onQuery, submitted, results, recentSearches, onSearch, onRecent, onPreview }: { query: string; onQuery: (value: string) => void; submitted: boolean; results: { doc: StudyDocument; excerpt: string; page: number }[]; recentSearches: string[]; onSearch: (event: FormEvent) => void; onRecent: (term: string) => void; onPreview: (doc: StudyDocument, page: number, excerpt: string) => void }) {
  return <div className="animate-fade-slide"><PageHeading eyebrow="SEARCH & EXPLORE" title="Find a topic across your library" subtitle="Search your saved file records. Document text indexing is not connected yet." />
    <form onSubmit={onSearch} className="relative mx-auto mb-7 max-w-3xl"><Search className="absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-indigo-500" /><input autoFocus value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Try “OSI model”, “deadlock”, or “normalization”..." className="w-full rounded-2xl border border-slate-200 bg-white py-4 pl-14 pr-32 text-sm shadow-md shadow-indigo-950/5 outline-none transition focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100" /><button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700">Search</button></form>
    {!submitted && recentSearches.length > 0 && <div className="mx-auto mb-7 max-w-3xl"><p className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-400 uppercase"><Clock3 className="h-3.5 w-3.5" /> Recent searches</p><div className="flex flex-wrap gap-2">{recentSearches.map((term) => <button key={term} onClick={() => onRecent(term)} className="cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-indigo-200 hover:text-indigo-700">{term}</button>)}</div></div>}
    {submitted && <div className="mx-auto max-w-3xl">{results.length ? <><div className="mb-4 flex items-center justify-between"><p className="text-xs font-semibold text-slate-600">{results.length} matching sample {results.length === 1 ? "passage" : "passages"} for <span className="text-indigo-700">“{query}”</span></p><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">DEMO SEARCH</span></div><div className="space-y-3">{results.map(({ doc, excerpt, page }, index) => <button key={`${doc.id}-${index}`} onClick={() => onPreview(doc, page, excerpt)} className="w-full cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-200 hover:shadow-md"><div className="flex items-center gap-3"><DocumentGlyph type={doc.type} /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-slate-800">{doc.name}</span><span className="mt-1 block text-xs text-slate-400">Page {page} · {doc.category}</span></span><ChevronRight className="h-4 w-4 text-slate-300" /></div><p className="mt-4 text-xs leading-6 text-slate-600"><Highlight text={excerpt} query={query} /></p></button>)}</div></> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><FileSearch className="mx-auto h-8 w-8 text-slate-300" /><h3 className="mt-3 font-display font-bold text-slate-800">No sample matches found</h3><p className="mt-1 text-xs text-slate-500">Try a topic such as OSI, deadlock, or DBMS.</p></div>}</div>}
    {!submitted && <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><p className="text-xs font-bold text-slate-700">Explore a common topic</p><div className="mt-3 flex flex-wrap gap-2">{["OSI model", "Deadlock", "normalization", "AVL trees", "TCP/IP"].map((topic) => <button key={topic} onClick={() => { onQuery(topic); }} className="cursor-pointer rounded-full bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">{topic}</button>)}</div></div>}
  </div>;
}

function SavedPage({ answers, onRemove, onOpen, onSource, onBrowse }: { answers: SavedAnswer[]; onRemove: (id: string) => void; onOpen: (id: string) => void; onSource: (source: SourceReference) => void; onBrowse: () => void }) {
  return <div className="animate-fade-slide"><PageHeading eyebrow="YOUR COLLECTION" title="Saved answers" subtitle="Keep useful explanations and their source references close at hand." action={<span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500">{answers.length} saved</span>} />
    {answers.length ? <div className="grid gap-4 xl:grid-cols-2">{answers.map((answer) => <article key={answer.id} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700"><Star className="h-3 w-3" /> SAVED {answer.savedAt}</span><IconAction label="Remove saved answer" danger onClick={() => onRemove(answer.id)}><Trash2 className="h-4 w-4" /></IconAction></div><h3 className="mt-4 text-xs font-bold text-slate-800">{answer.question}</h3><p className="mt-2 line-clamp-5 whitespace-pre-line text-[13px] leading-6 text-slate-600">{answer.answer.replace(/\*\*/g, "")}</p>{answer.sources.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{answer.sources.map((source, index) => <button key={index} onClick={() => onSource(source)} className="cursor-pointer rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-1.5 text-xs font-semibold text-indigo-700">{source.documentName} · p.{source.page}</button>)}</div>}<div className="mt-4 border-t border-slate-100 pt-3"><button onClick={() => onOpen(answer.conversationId)} className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800">Open conversation <ArrowRight className="h-3.5 w-3.5" /></button></div></article>)}</div> : <EmptyState icon={Bookmark} title="No saved answers yet" text="Save a helpful chat answer and it will be ready here when you need it." action="Start a study chat" onAction={onBrowse} />}
  </div>;
}

function HistoryPage({ conversations, query, onQuery, onOpen, onNew, onDelete }: { conversations: Conversation[]; query: string; onQuery: (value: string) => void; onOpen: (id: string) => void; onNew: () => void; onDelete: (id: string) => void }) {
  const filtered = conversations.filter((chat) => `${chat.title} ${chat.messages.at(-1)?.content ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const groups = ["Today", "Yesterday", "Previous 7 Days", "Older"].map((label) => ({
    label,
    chats: filtered.filter((chat) => historyGroup(chat.updatedAt) === label),
  })).filter((group) => group.chats.length > 0);
  return <div className="animate-fade-slide"><PageHeading eyebrow="YOUR STUDY ACTIVITY" title="Chat history" subtitle="Revisit a topic, continue the conversation, or clear out old chats." action={<AppButton onClick={onNew} variant="primary"><Plus className="h-4 w-4" /> New conversation</AppButton>} />
    <label className="relative mb-6 block max-w-xl"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search conversations..." aria-label="Search conversations" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-blue-300 focus:ring-4 focus:ring-blue-100" /></label>
    {filtered.length ? <div className="max-w-4xl space-y-7">{groups.map((group) => <section key={group.label}><h2 className="mb-3 text-xs font-bold tracking-[.14em] text-slate-400 uppercase">{group.label}</h2><div className="space-y-3">{group.chats.map((chat) => {
      const associatedDocs = [...new Set(chat.messages.flatMap((message) => message.sources.map((source) => source.documentName)))].slice(0, 3);
      return <article key={chat.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md sm:flex-row sm:items-start">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><MessageSquare className="h-4 w-4" /></span>
        <button type="button" onClick={() => onOpen(chat.id)} className="min-w-0 flex-1 cursor-pointer text-left">
          <span className="block truncate text-sm font-bold text-slate-800">{chat.title}</span>
          <span className="mt-1 block truncate text-xs text-slate-500">{chat.messages.at(-1)?.content.replace(/\*\*/g, "") ?? "No messages yet"}</span>
          {associatedDocs.length > 0 && <span className="mt-2 flex flex-wrap gap-1.5">{associatedDocs.map((name) => <span key={name} className="inline-flex max-w-full items-center gap-1 truncate rounded-md bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700"><FileText className="h-3 w-3 shrink-0" />{name}</span>)}</span>}
          <span className="mt-2 block text-[11px] text-slate-400">Updated {chat.updatedAt} · {chat.messages.length} messages</span>
        </button>
        <div className="flex shrink-0 items-center gap-2 sm:pt-1"><AppButton onClick={() => onOpen(chat.id)}>Open chat</AppButton><IconAction label="Delete conversation" onClick={() => onDelete(chat.id)} danger><Trash2 className="h-4 w-4" /></IconAction></div>
      </article>;
    })}</div></section>)}</div> : <EmptyState icon={History} title="No conversations found" text="Try a different search or start a new study chat." action="New conversation" onAction={onNew} />}
  </div>;
}

function historyGroup(updatedAt: string) {
  const normalized = updatedAt.toLowerCase();
  if (/just now|today|minute|hour/.test(normalized)) return "Today";
  if (normalized.includes("yesterday")) return "Yesterday";
  const daysAgo = normalized.match(/(\d+)\s+days?\s+ago/);
  if (daysAgo) return Number(daysAgo[1]) <= 7 ? "Previous 7 Days" : "Older";
  const date = new Date(updatedAt);
  if (!Number.isNaN(date.getTime())) {
    const days = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (days <= 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days <= 7) return "Previous 7 Days";
  }
  return "Older";
}

function ProfilePage({ user, initials, onEdit, onSignOut }: { user: WorkspaceUser | null; initials: string; onEdit: () => void; onSignOut: () => void }) {
  return <div className="animate-fade-slide">
    <PageHeading eyebrow="YOUR ACCOUNT" title="Profile" subtitle="Manage your student account details and sign-in information." />
    <section className="max-w-3xl overflow-hidden rounded-[24px] border border-violet-100 bg-white shadow-sm">
      <div className="h-32 bg-[#fff8e8]" />
      <div className="px-5 pb-6 sm:px-8">
        <div className="-mt-11 flex flex-wrap items-end justify-between gap-4">
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white bg-[#82420f] text-2xl font-bold text-white">{initials}</span>
          <AppButton onClick={onEdit}><Pencil className="h-4 w-4" /> Edit profile</AppButton>
        </div>
        <h2 className="mt-4 font-display text-2xl font-extrabold text-[#472106]">{user?.name ?? "Student"}</h2>
        <p className="mt-1 text-sm text-slate-500">{user?.email ?? "Sign in to connect your account"}</p>
        <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <SettingRow label="Account type" value="Student" />
          <SettingRow label="Authentication" value="Secure Clerk account" />
          <SettingRow label="Account status" value={user ? "Active" : "Preview mode"} />
          <SettingRow label="Profile details" value="Managed securely by Clerk" />
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fff9eb] p-4">
          <div><p className="text-sm font-bold text-slate-800">Account security</p><p className="mt-1 text-xs text-slate-500">Update your email and personal details through Clerk.</p></div>
          <button type="button" onClick={onSignOut} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-rose-100 bg-white px-3.5 py-2.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50"><LogOut className="h-4 w-4" /> Sign out</button>
        </div>
      </div>
    </section>
  </div>;
}

function SettingsPage({ user, preferences, onChange, onToast, onSignOut, onEditProfile }: { user: WorkspaceUser | null; preferences: Preferences; onChange: (next: Partial<Preferences>) => void; onToast: (message: string) => void; onSignOut: () => void; onEditProfile: () => void }) {
  return <div className="animate-fade-slide"><PageHeading eyebrow="PREFERENCES" title="Settings" subtitle="Personalize your study workspace and account details." />
    <div className="grid max-w-5xl gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><UserRound className="h-5 w-5" /></span><div><h3 className="text-sm font-bold text-slate-800">Account settings</h3><p className="text-xs text-slate-400">Your Clerk-managed account</p></div></div>
        <div className="mt-5 space-y-3"><SettingRow label="Name" value={user?.name ?? "Student"} /><SettingRow label="Email" value={user?.email ?? "Not available"} /><SettingRow label="Status" value={user ? "Signed in" : "Preview mode"} /></div>
        <div className="mt-5 flex flex-wrap gap-2"><AppButton onClick={onEditProfile}><Pencil className="h-3.5 w-3.5" /> Edit profile</AppButton><button type="button" onClick={onSignOut} className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"><LogOut className="h-4 w-4" /> Sign out</button></div>
      </section>
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Settings2 className="h-5 w-5" /></span><div><h3 className="text-sm font-bold text-slate-800">Appearance</h3><p className="text-xs text-slate-400">Choose a comfortable study space</p></div></div>
        <div className="mt-5 divide-y divide-slate-100">
          <div className="flex items-center justify-between gap-3 py-3"><div><p className="text-xs font-semibold text-slate-700">Color theme</p><p className="mt-1 text-xs text-slate-400">Light or soft slate</p></div><select value={preferences.theme} onChange={(event) => onChange({ theme: event.target.value as Preferences["theme"] })} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600"><option value="light">Light</option><option value="soft">Soft slate</option></select></div>
          <PreferenceToggle label="Study reminders" description="Show study notifications in the workspace" checked={preferences.notifications} onChange={(checked) => onChange({ notifications: checked })} />
          <PreferenceToggle label="Compact document cards" description="Reduce spacing in your document library" checked={preferences.compactCards} onChange={(checked) => onChange({ compactCards: checked })} />
          <PreferenceToggle label="Show sample citations" description="Display source references beneath prepared answers" checked={preferences.showCitations} onChange={(checked) => onChange({ showCitations: checked })} />
        </div>
      </section>
      <section className="rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50/80 to-white p-5 shadow-sm sm:p-6 lg:col-span-2">
        <h3 className="text-sm font-bold text-slate-800">Chat preferences & demo information</h3>
        <p className="mt-2 text-sm leading-6 text-slate-500">PDFs and images are stored in private Azure Blob Storage; document records are stored in MongoDB. Conversations, selected files, and preferences stay in this browser. PDF text extraction, AI processing, and RAG are not connected.</p>
        <button onClick={() => onToast("Your preferences are saved in this browser.")} className="mt-3 text-xs font-bold text-violet-700 hover:underline">Confirm saved preferences</button>
      </section>
    </div>
  </div>;
}

function SettingRow({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between border-b border-slate-100 pb-3 last:border-0 last:pb-0"><span className="text-xs font-semibold text-slate-400">{label}</span><span className="max-w-[65%] truncate text-right text-[13px] font-semibold text-slate-700">{value}</span></div>; }
function PreferenceToggle({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) { return <div className="flex items-center justify-between gap-4 py-3"><div><p className="text-xs font-semibold text-slate-700">{label}</p><p className="mt-1 text-xs text-slate-400">{description}</p></div><button type="button" role="switch" aria-label={label} aria-checked={checked} onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${checked ? "bg-violet-600" : "bg-slate-200"}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${checked ? "left-6" : "left-1"}`} /></button></div>; }
function EmptyState({ icon: Icon, title, text, action, onAction }: { icon: LucideIcon; title: string; text: string; action: string; onAction: () => void }) { return <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500"><Icon className="h-6 w-6" /></span><h3 className="mt-4 font-display text-base font-bold text-slate-800">{title}</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">{text}</p><AppButton variant="primary" className="mt-4" onClick={onAction}>{action}</AppButton></div>; }
