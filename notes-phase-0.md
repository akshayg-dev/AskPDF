# Phase 0 — Architecture Overview

## What we're building
AskPDF: upload a PDF, ask questions about it, get answers grounded in the actual document content (RAG — Retrieval-Augmented Generation).

## Why RAG instead of just asking the LLM directly
- LLMs don't know about private/uploaded documents.
- LLMs have a limited context window — can't just paste a 300-page PDF into every request.
- LLMs can hallucinate — RAG grounds answers in retrieved real text instead of guesses.

## The 5 core layers
1. **Frontend (React + Tailwind)** — what the user interacts with, runs in the browser.
2. **Backend (Node.js + Express)** — the "brain"; only thing allowed to talk to DB/AI.
3. **MongoDB** — structured, exact-lookup data (users, PDF metadata, chat history).
4. **Qdrant (vector DB)** — meaning-based similarity search over PDF text chunks.
5. **Gemini API** — generates embeddings, generates final answers.

## Key architectural rule
Frontend never talks directly to the database or the AI API — always goes through the backend.

**Why:**
- Security — API keys/DB credentials would be exposed in browser dev tools otherwise.
- Control — backend can validate/rate-limit/sanitize before sensitive systems are touched.
- Business logic — e.g. "user can only see their own PDFs" must be enforced server-side.

## MongoDB vs Qdrant — the real distinction
Not "which app feature they're used for" — it's the **type of query**:
- MongoDB → exact/structured lookup (e.g. find PDFs where userId = X).
- Qdrant → meaning-based similarity search (e.g. find chunks similar in meaning to this question, even if wording differs entirely).

Both may store data related to the same PDF chunk — Qdrant finds *which* chunk is relevant (via embeddings), but the actual human-readable text still needs to live somewhere retrievable (MongoDB or alongside the vector) to hand back to Gemini/display to the user.

## Why embeddings are needed
1. **Accuracy** — only relevant chunks are sent to the LLM, reducing hallucination risk.
2. **Context window limits** — LLMs can't accept unlimited text per request.
3. **Cost/speed** — sending only relevant chunks instead of the full document is cheaper and faster (billed by tokens).

## Full request flow (user asks a question)
1. User submits question in React frontend.
2. Frontend → HTTP request → Backend.
3. Backend converts question to embedding via Gemini.
4. Backend queries Qdrant → gets top matching chunks.
5. Backend builds prompt (chunks + question) → sends to Gemini.
6. Gemini generates grounded answer.
7. Backend returns answer to frontend → chat history saved to MongoDB.

## Roadmap logic
Backend-first (Phases 1-7), then frontend once there's something real to connect to (Phases 8-9), then AI only after backend fluency is solid (Phases 10-13), then auth/production hardening last (14-21). Deliberate ordering — AI code should feel like logic, not magic.
