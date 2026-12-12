# SyllabusGPT client

Next.js frontend for SyllabusGPT. Clerk handles authentication directly; the
workspace reads the signed-in user's name and email from Clerk. No separate API
server or MongoDB profile service is required.

After sign-in, the workspace opens directly to AI Chat. Documents, chat history,
profile, and settings are available from the responsive workspace navigation.
Uploads, document processing, and assistant answers are frontend demonstrations
stored in the browser; no live AI or PDF-processing service is connected.

## Setup

Create `.env.local` from `.env.example` and configure the Clerk keys for your
Clerk application. Keep `CLERK_SECRET_KEY` server-only.

```powershell
npm install
npm run dev
```

Document reading, AI answers, and RAG remain simulated in this phase.
