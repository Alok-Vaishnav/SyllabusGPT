# SyllabusGPT API

Independent Express API for Clerk-authenticated document storage and private retrieval. Original files are stored in a private Azure Blob Storage container; MongoDB stores document metadata and blob names. PDF text is chunked, embedded with Gemini, and stored with the Pinecone Documents API. Retrieval returns authorized source chunks only; LLM answer generation is not implemented.

## Requirements

- Node.js 22 or newer and npm
- MongoDB connection string
- The Clerk secret key for the same Clerk application used by `client/`
- Azure Storage account with permission to create/read/write/delete blobs and generate service SAS URLs

## Configure and run

From the project root:

```powershell
cd backend
Copy-Item .env.example .env
```

Configure `backend/.env`:

| Variable | Description |
| --- | --- |
| `PORT` | API port; default example uses `5000` |
| `CLIENT_URL` | Exact frontend origin, normally `http://localhost:3000` |
| `MONGODB_URI` | MongoDB connection string |
| `CLERK_SECRET_KEY` | Server-only Clerk secret for the existing Clerk application |
| `AZURE_STORAGE_CONNECTION_STRING` | Optional account connection string containing `AccountName` and `AccountKey`; use this **or** the two account variables below |
| `AZURE_STORAGE_ACCOUNT_NAME` | Storage account name; required with account-key authentication |
| `AZURE_STORAGE_ACCOUNT_KEY` | Storage account key; required with account-name authentication |
| `AZURE_STORAGE_CONTAINER_NAME` | Private container name; defaults to `syllabusgpt-documents` |
| `MAX_FILE_SIZE_MB` | Optional per-file limit in MiB; defaults to `10` |
| `DOWNLOAD_URL_TTL_SECONDS` | Optional SAS lifetime; defaults to `300`, maximum `3600` |
| `MAX_FILES_PER_UPLOAD` | Optional per-request upload count; defaults to `10` |
| `GEMINI_API_KEY` | Optional server-only key used to generate embeddings; keep it private |
| `GEMINI_EMBEDDING_MODEL` | Optional Gemini embedding model; defaults to `gemini-embedding-2` |
| `GEMINI_EMBEDDING_DIMENSIONS` | Optional output vector size; defaults to `1024` |
| `PINECONE_API_KEY` | Optional server-only key for the existing Pinecone integration |
| `PINECONE_INDEX_NAME` | Optional Pinecone index name; defaults to `syllabusgpt` |
| `PINECONE_HOST` | Optional Pinecone index host |
| `RAG_TOP_K` | Optional number of best chunks returned per query; defaults to `3`, maximum `100` |

Use either `AZURE_STORAGE_CONNECTION_STRING` or the account name and account key pair; do not configure both. SAS connection strings without an account key are not accepted because this API signs read-only per-blob SAS URLs locally. Keep `.env` private and never add Azure or Clerk secrets to the frontend.

Install dependencies and run the API:

```powershell
npm install
npm start
```

`npm run dev` starts Node's watch mode. At startup the API connects to MongoDB, creates the configured container if it is missing, and verifies that the container does not allow public access. Azure containers created by the SDK are private by default. If an existing container is public, startup fails without changing its access setting; make it private in Azure first.

The client also needs this value in `client/.env.local`:

```dotenv
NEXT_PUBLIC_BACKEND_URL=http://localhost:5000
```

## API

Document endpoints require a valid Clerk session token in `Authorization: Bearer <token>`. Ownership is derived from the verified Clerk user ID; clients cannot choose an owner. Error responses do not include cloud credentials or blob names.

| Method and path | Description |
| --- | --- |
| `GET /` | Public JSON confirmation that the API is running, with a link to its health endpoint. |
| `GET /api/health` | Public health status and upload-size limit. |
| `GET /api/documents` | List the authenticated user's documents and storage usage (`totalDocuments`, `totalStorageBytes`, `totalStorageMegabytes`). |
| `POST /api/documents/upload` | Multipart PDF upload, accepting repeated `files` fields and/or one `file` field. Each file has an independent result. |
| `GET /api/documents/:id` | Get metadata for an owned document. |
| `GET /api/documents/:id/preview` | Generate a short-lived, read-only inline SAS URL for an owned PDF. |
| `GET /api/documents/:id/download` | Generate a short-lived, read-only SAS URL with attachment disposition for an owned PDF. |
| `DELETE /api/documents/:id` | Delete that PDF's Pinecone namespace, Azure blob, then MongoDB metadata; pending metadata is retained if cleanup fails. |
| `POST /api/rag/query` | Search only active PDF namespaces owned by the authenticated user and return ranked chunks. |

The RAG request accepts `query` and optional `documentIds`; it never accepts a user ID or Pinecone namespace. Selected IDs are checked against the authenticated user's eligible MongoDB records. If any selected ID is unavailable or belongs to another user, the request returns `404` without searching Pinecone. Searches run one namespace at a time using the MongoDB document ID, and empty results return `No relevant information was found in your uploaded documents.`

Example request:

```json
{
  "query": "What was my job role?",
  "documentIds": ["64b000000000000000000001"]
}
```

The response contains the normalized query, ranked chunk text, document ID, filename, chunk index, and actual Pinecone score. It does not generate an LLM answer.

Uploads require the `.pdf` extension, `application/pdf` MIME type, and `%PDF-` signature. Blob names follow `users/{clerkUserId}/documents/{documentId}/{safeFileName}.pdf`. MongoDB stores `blobName` and container name, not a public URL or file bytes. Per-user usage is derived from the user's saved MongoDB records; it is not an Azure billing/usage report and no quota is implied.

## Azure setup

1. Create or select an Azure Storage account.
2. In **Networking / Configuration**, ensure anonymous blob access is disabled.
3. Use a private container named `syllabusgpt-documents`, or set another container name in the backend environment. The API creates a missing container privately.
4. Configure either the account connection string or account name/key pair in `backend/.env`. Use restricted credentials for the target storage account.
5. Start the API and check `GET http://localhost:5000/api/health`.
6. Sign in through the existing Clerk app and test upload, preview, download, and deletion from My Documents.

## Standalone Azure image upload test

The backend includes a separate CLI test that uploads one local image to the **existing** `syllabusgptstorage` account and private `syllabus-pdfs` container. It does not create containers, use MongoDB, or alter the PDF upload flow. It first reports whether it connected to the existing private Azure container, validates PNG/JPG/JPEG/WebP extension, MIME and file signature, enforces a 10 MiB default size limit, uploads to a unique `test-images/` name, verifies that Blob exists, and prints an HTTPS-only read SAS URL with read permission that expires in 15 minutes.

After adding Azure credentials to `backend/.env`, run from the project root:

```powershell
cd backend
npm run test:azure-image -- "C:\path\to\sample-image.png"
```

After a successful run, confirm the reported `test-images/...` Blob in the Azure portal under the `syllabus-pdfs` container, then open the printed temporary URL in a browser. The URL is read-only and expires after 15 minutes. The test image remains in the private container after success; remove test Blobs manually in Azure if desired. Set `AZURE_IMAGE_TEST_MAX_FILE_SIZE_MB` to change the optional local test size cap.

## Consistency and deletion retries

Document deletion first marks the MongoDB record `deletionStatus: "pending"`, then removes the PDF's Pinecone namespace, the Azure Blob, and finally the MongoDB record. If an external operation fails, the record remains visible as deletion-pending and repeating the delete request safely retries cleanup. Pending records cannot be previewed or downloaded.

Run the manual reconciliation check periodically (not on user requests) to compare active MongoDB document references with Azure `users/` Blobs, detect missing Blobs, orphan Blobs, duplicate references, container mismatches, and ownership/path mismatches:

```powershell
cd backend
npm run reconcile:azure
```

The reconciliation command reports findings and does not delete or modify data. Gemini embedding generation is provided as a standalone service and is not automatically run during PDF upload or connected to Pinecone writes. When `GEMINI_API_KEY` is set, backend startup sends one short connectivity-check sentence to Gemini and reports `CONNECTED` only if a valid embedding is returned. A failed check is logged safely and does not prevent the rest of the backend from starting. To make a live, safe embedding request manually, run:

```powershell
cd backend
npm run test:embedding
```

The test submits one short sample sentence and logs only success/failure and the resulting vector dimension. It does not print the API key or vector values.

## Switching from Cloudflare R2

Existing R2 document records and blobs are not copied automatically. Records without `blobName` remain visible as metadata but preview/download/delete return a migration-required response instead of removing the metadata. Migrate each existing object into the Azure naming layout and update its MongoDB record before removing the old R2 object.

## Checks

```powershell
npm test
npm run check
```

Tests cover configuration validation, Azure SAS generation, filename/PDF validation, and the health response. Live Azure, MongoDB, and Clerk verification requires valid local credentials and a signed-in session.
