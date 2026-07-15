# AskPDF

An AI-powered application that lets you upload a PDF and ask natural-language questions about its content. Answers are generated using Retrieval-Augmented Generation (RAG) — grounded in the actual document, not general model knowledge.

This project is being built from first principles as a deep-learning exercise, not a quick tutorial clone. Every architectural decision, technology choice, and line of code is understood before it's written.

---

## Tech Stack

**Frontend**
- React
- Tailwind CSS

**Backend**
- Node.js
- Express.js

**Database**
- MongoDB — structured data (users, PDF metadata, chat history)

**AI**
- Gemini API — embeddings generation + answer generation

**Vector Database**
- Qdrant — semantic similarity search over PDF chunks

**Planned (later phases)**
- Redis — caching / session management
- Background workers — async PDF processing
- Docker — containerization
- Cloud deployment

---

## Architecture Overview

```
┌─────────────┐      HTTP       ┌──────────────┐      Driver      ┌──────────┐
│   FRONTEND   │ ───requests───▶ │   BACKEND     │ ───queries─────▶ │ DATABASE │
│  (React)     │ ◀───JSON──────  │ (Node+Express)│ ◀───results─────  │(MongoDB) │
└─────────────┘                 └──────┬───────┘                  └──────────┘
                                        │
                            ┌───────────┴────────────┐
                            │                         │
                     ┌──────▼──────┐          ┌───────▼───────┐
                     │  GEMINI API │          │ QDRANT (Vector │
                     │ (AI Model)  │          │   Database)    │
                     └─────────────┘          └────────────────┘
```

**Core rule:** the frontend never talks directly to the database or the AI API. All requests are routed through the backend, which keeps API keys and DB credentials secure and enforces business logic (e.g. a user can only access their own PDFs).

### Request flow (example: asking a question about a PDF)

1. User submits a question via the React frontend.
2. Frontend sends an HTTP request to the backend.
3. Backend converts the question into an embedding via Gemini.
4. Backend queries Qdrant for the most semantically similar PDF chunks.
5. Backend builds a prompt (question + retrieved chunks) and sends it to Gemini.
6. Gemini generates an answer grounded in the retrieved context.
7. Backend returns the answer to the frontend; chat history is saved to MongoDB.

---

## Project Roadmap

| Phase | Topic |
|---|---|
| 0 | Architecture overview |
| 1 | Internet / browsers / frontend / backend / DB fundamentals |
| 2 | Node.js fundamentals |
| 3 | Express fundamentals |
| 4 | MongoDB fundamentals |
| 5 | Backend APIs |
| 6 | File upload system |
| 7 | PDF processing |
| 8 | React fundamentals |
| 9 | Frontend development |
| 10 | AI fundamentals |
| 11 | Embeddings |
| 12 | Vector databases |
| 13 | RAG pipeline |
| 14 | Chat system |
| 15 | Authentication |
| 16 | Redis |
| 17 | Background workers |
| 18 | Docker |
| 19 | Deployment |
| 20 | Resume writing |
| 21 | Interview preparation |

---

## Progress Log

> Updated daily. Each entry links to that day's notes/code and summarizes what was learned and built.

### Phase 0 — Architecture Overview
- Defined the full system architecture and data flow.
- Understood why frontend never talks directly to DB/AI (security, control, business logic).
- Understood the distinction between MongoDB (exact/structured lookup) and Qdrant (meaning-based similarity search).
- Understood why embeddings are needed instead of sending full PDF text to the LLM every time (accuracy + context window limits + cost).

---

## Folder Structure

_(Will grow as the project progresses — each new folder is explained when introduced.)_

```
askpdf/
├── README.md
└── docs/
    └── notes-phase-0.md
```
