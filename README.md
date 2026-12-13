# SyllabusGPT

SyllabusGPT has two independent applications:

- `client/` — Next.js frontend with the existing Clerk sign-in and sign-up flows.
- `backend/` — Express REST API for authenticated PDF uploads, private Azure Blob Storage, and MongoDB document metadata.

Document text extraction, AI processing, and RAG are not part of this implementation.

## Setup

Configure `client/.env.local` with the Clerk frontend keys and `NEXT_PUBLIC_BACKEND_URL=http://localhost:5000`. Keep `CLERK_SECRET_KEY` server-only.

Create `backend/.env` from `backend/.env.example` and configure MongoDB, Clerk, and Azure Storage credentials. Do not commit either environment file.

In PowerShell, start the backend and frontend in separate terminals:

```powershell
cd backend
npm install
npm run dev
```

```powershell
cd client
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The `/workspace` route
requires a signed-in Clerk session. See [backend/README.md](./backend/README.md)
for backend environment variables, API endpoints, and storage setup.
