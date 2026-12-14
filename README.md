# SyllabusGPT

SyllabusGPT is an AI-powered study assistant that helps students organize course materials and ask questions about their documents. Upload your PDFs, and SyllabusGPT extracts, indexes, and retrieves the relevant passages to answer your questions.

## Table of Contents

- [Features](#features)
- [Status](#status)
- [Architecture](#architecture)
- [System Design](#system-design)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Environment Variables](#environment-variables)
- [RAG Pipeline](#rag-pipeline)
- [API Reference](#api-reference)
- [Security](#security)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [License](#license)

## Features

- **Authentication** with Clerk sign-in and sign-up
- **PDF uploads** stored in a private Azure Blob Storage container
- **Text extraction and chunking** for PDF documents
- **Semantic search** over your documents using ChromaDB and Google Gemini embeddings
- **Per-user isolation** so each user only searches their own documents

## Status

| Component | Status |
|---|---|
| PDF upload and Azure storage | Complete |
| Text extraction and chunking | Complete |
| Embedding generation and vector storage | Complete |
| Retrieval (similarity search with ownership filters) | Complete |
| Chat interface in the frontend | In progress |
| Chat endpoint connecting retrieval to AI responses | In progress |

## Architecture

SyllabusGPT consists of two independent applications:

- **`client/`**: Next.js frontend with Clerk authentication and the AI chat interface.
- **`backend/`**: Express REST API handling PDF uploads, Azure Blob Storage, MongoDB metadata, and the RAG pipeline.

## System Design

![SyllabusGPT end-to-end RAG architecture](docs/images/system-design.png)

The diagram shows the two main workflows, document ingestion and RAG retrieval, and the persistent data stores they share.

### Request flow

1. **Student** uploads a PDF or asks a question in the **Next.js + TypeScript** web app.
2. **Clerk** authenticates the user.
3. **Node.js / Express** acts as the backend API. It orchestrates storage, retrieval, and AI calls. Uploads go to the ingestion pipeline, and questions go to the retrieval pipeline.

### Document ingestion (build the knowledge base)

1. **PDF Upload:** The backend receives the file.
2. **Azure Blob Storage:** The original PDF is stored.
3. **PDF Text Extraction:** Text is pulled from the document.
4. **Paragraph-Based Chunking:** Text is split into chunks at paragraph boundaries.
5. **Gemini Embeddings:** Each chunk is converted to a vector.
6. **ChromaDB:** Vectors and text chunks are stored in the shared collection.

### RAG retrieval (answer with relevant context)

1. **Student Question:** The backend receives the question.
2. **Gemini Query Embedding:** The question is embedded with the same Gemini model used for ingestion.
3. **ChromaDB Similarity Search:** The shared collection is searched for the closest chunks.
4. **Relevant Chunks:** The top matches are selected.
5. **Context Construction:** The chunks are assembled into a prompt context.
6. **Gemini LLM:** The model generates an answer from the context.
7. **AI Answer:** The answer is returned to the student.

### Persistent data

| Store | Contents |
|---|---|
| Azure Blob Storage | Original PDF files |
| ChromaDB (shared collection) | Vector embeddings and text chunks |
| MongoDB | Application data and document metadata |

All data access goes through the backend. The frontend never talks to a database or storage service directly. Ingestion and retrieval use the same Gemini embedding model, which keeps query vectors comparable to stored vectors.

## Project Structure

```
SyllabusGPT/
├── client/                          # Next.js frontend
│   ├── src/
│   │   ├── app/                     # App Router pages
│   │   │   ├── (auth)/              # Sign-in and sign-up routes
│   │   │   ├── (home)/              # Landing page
│   │   │   ├── (workspace)/         # Protected workspace routes
│   │   │   ├── globals.css
│   │   │   └── layout.tsx
│   │   ├── components/
│   │   │   ├── auth/                # Authentication components
│   │   │   ├── dev/                 # Development-only tools
│   │   │   └── home/
│   │   │       ├── chat/            # Chat components
│   │   │       └── shared/          # Shared UI components
│   │   ├── data/                    # Mock data for development
│   │   ├── lib/
│   │   │   └── documentsApi.ts      # Backend API client
│   │   ├── types/                   # TypeScript types
│   │   └── proxy.ts                 # API proxy
│   ├── .env.local                   # Frontend environment variables
│   ├── next.config.ts
│   └── package.json
│
├── backend/                         # Express REST API
│   ├── src/
│   │   ├── app.js                   # Express app configuration
│   │   ├── config.js                # Configuration loader
│   │   ├── server.js                # Entry point
│   │   ├── middleware/
│   │   │   └── auth.js              # Clerk authentication middleware
│   │   ├── models/
│   │   │   └── Document.js          # Mongoose document model
│   │   ├── routes/
│   │   │   ├── documents.js         # Upload, list, and delete endpoints
│   │   │   └── health.js            # Health check
│   │   ├── services/
│   │   │   ├── azureBlobService.js       # Azure Blob Storage operations
│   │   │   ├── chunkingService.js        # Paragraph-based chunking
│   │   │   ├── embeddingService.js       # Gemini embeddings
│   │   │   ├── pdfExtractionService.js   # PDF text extraction
│   │   │   └── chromaService.js          # ChromaDB vector operations <!-- verify filename -->
│   │   └── scripts/
│   │       └── check-gemini-embedding.js # Embedding connectivity check
│   ├── test/
│   ├── .env                         # Backend environment variables (not committed)
│   ├── .env.example                 # Backend environment template
│   ├── package.json
│   └── README.md
│
├── docs/
│   └── images/
│       └── system-design.png        # System design diagram
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js v18 or higher
- MongoDB (local instance or cloud, such as MongoDB Atlas)
- Azure Storage Account with Blob Storage enabled
- ChromaDB server or instance <!-- verify hosting option -->
- Google Cloud API key with access to Gemini embeddings
- Clerk account for authentication

## Setup

### 1. Start ChromaDB

Run a ChromaDB server locally or point to an existing instance. <!-- verify: add the exact command or Docker image used in your project -->

```bash
# Example only: replace with your project's actual command
docker run -p 8000:8000 chromadb/chroma
```

Note the server URL for `CHROMA_URL`.

### 2. Configure the backend

Copy the template and fill in your values:

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

The server starts on port 5000 by default.

### 3. Configure the frontend

Create `client/.env.local`:

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
NEXT_PUBLIC_BACKEND_URL=http://localhost:5000
```

Then install dependencies and start the app:

```bash
cd client
npm install
npm run dev
```

The frontend runs on port 3000.

> **Windows users:** The commands above work in PowerShell as well. Run them one at a time, or use `;` to chain them if your shell requires it.

### 4. Run the application

1. Start ChromaDB.
2. Start the backend (port 5000).
3. Start the frontend (port 3000).
4. Open [http://localhost:3000](http://localhost:3000).
5. Sign in or sign up with Clerk.
6. Go to `/workspace` to upload documents and start chatting.

## Environment Variables

### Frontend (`client/.env.local`)

| Variable | Required | Secret | Description |
|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | No | Clerk publishable key. Bundled into client code. |
| `CLERK_SECRET_KEY` | Yes | Yes | Clerk secret key. Server-only. |
| `NEXT_PUBLIC_BACKEND_URL` | Yes | No | Backend base URL. Bundled into client code, so it is visible to browsers. |

### Backend (`backend/.env`)

| Variable | Required | Secret | Description |
|---|---|---|---|
| `MONGODB_URI` | Yes | Yes | MongoDB connection string |
| `CLERK_SECRET_KEY` | Yes | Yes | Clerk secret key |
| `CLERK_JWT_ISSUER` | Yes | No | Clerk JWT issuer URL, used to verify tokens |
| `AZURE_STORAGE_CONNECTION_STRING` | Yes | Yes | Azure Storage connection string |
| `AZURE_CONTAINER_NAME` | Yes | No | Private blob container name (e.g., `documents`) |
| `AZURE_DOWNLOAD_URL_TTL` | No | No | Lifetime of download URLs, in seconds |
| `CHROMA_URL` | Yes | No | ChromaDB server URL (e.g., `http://localhost:8000`) <!-- verify --> |
| `CHROMA_COLLECTION` | No | No | Shared collection name (default: `syllabusgpt`) <!-- verify --> |
| `GEMINI_API_KEY` | Yes | Yes | Google Gemini API key |
| `GEMINI_EMBEDDING_MODEL` | Yes | No | Embedding model (`gemini-embedding-2`) |
| `GEMINI_EMBEDDING_DIMENSIONS` | Yes | No | Vector size (`1024`) |
| `PORT` | No | No | Server port (default `5000`) |

## RAG Pipeline

1. **Upload.** The client sends a PDF to the Express API. The file is stored in a private Azure Blob Storage container, and MongoDB records the metadata (`userId`, `fileName`, `blobName`, `status`).
2. **Extraction.** `pdfExtractionService.js` downloads the PDF and extracts its text, page count, and metadata using `pdf-parse` v2.4.5. It validates the buffer and handles password-protected and invalid files.
3. **Chunking.** `chunkingService.js` splits the text at paragraph boundaries. <!-- verify: confirm the paragraph-splitting logic and any max chunk size -->
4. **Embedding.** `embeddingService.js` sends each chunk to Gemini (`gemini-embedding-2` via `@google/genai`) and produces a 1024-dimensional vector. Dimensions are validated on every response.
5. **Storage.** `chromaService.js` writes each chunk and its vector to the shared ChromaDB collection. Each record stores the chunk text along with `documentId`, `userId`, `chunkIndex`, and `pageNumber` as metadata. <!-- verify metadata keys -->
6. **Retrieval.** A query is embedded with the same Gemini model, and ChromaDB returns the top-k most similar chunks. Results are filtered by `userId` and `documentId` to enforce ownership, and each result includes the chunk text, metadata, and similarity score.

## API Reference

All endpoints require a valid Clerk session token in the `Authorization` header.

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/documents/upload` | Upload a PDF document |
| `GET` | `/api/documents` | List the current user's documents |
| `DELETE` | `/api/documents/:id` | Delete a document and its vectors in ChromaDB |
| `GET` | `/api/health` | Health check, including storage usage |

### Upload a document

```bash
curl -X POST http://localhost:5000/api/documents/upload \
  -H "Authorization: Bearer <CLERK_SESSION_TOKEN>" \
  -F "file=@./lecture-notes.pdf"
```

<!-- verify: form field name ("file") and response shape against documents.js -->

Example response:

```json
{
  "id": "64f1c2a9e4b0a1234567890a",
  "fileName": "lecture-notes.pdf",
  "status": "processing"
}
```

### Delete a document

Deleting a document removes its MongoDB record and its vectors in ChromaDB. Only the chunks tagged with that document's `documentId` are deleted, so other users' data is unaffected.

## Security

- **Private storage:** PDFs are kept in a private Azure Blob container. Files are never publicly accessible.
- **Time-limited access:** Download URLs expire after `AZURE_DOWNLOAD_URL_TTL` seconds.
- **Authentication:** Requests are authenticated with Clerk through the backend middleware.
- **Ownership checks:** Every document record and ChromaDB query is filtered by `userId`, so users cannot read each other's content.
- **Backend-only data access:** The frontend never connects to MongoDB, Azure, or ChromaDB directly.
- **Secrets:** Keep `.env` and `.env.local` out of version control. Only `NEXT_PUBLIC_*` variables are exposed to the browser.

## Testing

Run the backend test suite:

```bash
cd backend
npm test
```

Run linting:

```bash
cd backend
npm run check
```

Verify Gemini embedding connectivity:

```bash
cd backend
npm run test:embedding
```

## Troubleshooting

### `EADDRINUSE: address already in use :::5000`

Another process is using port 5000. Either stop that process or change `PORT` in `backend/.env`.

### `Class constructor PDFParse cannot be invoked without 'new'`

The `pdf-parse` version or syntax is incorrect. Check that:

- You are using `pdf-parse` v2.4.5 or higher.
- The parser is created with `new PDFParse({ data: pdfBuffer })`.
- `await parser.destroy()` is called in a `finally` block.

### ChromaDB connection refused

The backend cannot reach the ChromaDB server. Check that:

- The ChromaDB server is running.
- `CHROMA_URL` matches the host and port it listens on.
<!-- verify: add any other ChromaDB-specific errors you have encountered -->

## Roadmap

- [ ] Connect retrieval to the chat endpoint so answers are generated from document context
- [ ] Add `client/.env.example` to match the backend template
- [ ] Add a LICENSE file

## License

This project is licensed under the terms in the [LICENSE](LICENSE) file.