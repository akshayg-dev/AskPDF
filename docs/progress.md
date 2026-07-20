# Progress Log

Daily record of what was learned and built, in order. Each phase's detailed notes live alongside this file in `docs/` (e.g. `docs/notes-phase-0.md`).

---

### Phase 0 — Architecture Overview
- Defined the full system architecture and data flow.
- Understood why frontend never talks directly to DB/AI (security, control, business logic).
- Understood the distinction between MongoDB (exact/structured lookup) and Qdrant (meaning-based similarity search).
- Understood why embeddings are needed instead of sending full PDF text to the LLM every time (accuracy + context window limits + cost).
- Set up GitHub repo, wrote initial README and architecture notes.

📎 Detailed notes: [notes-phase-0.md](notes-phase-0.md)

---

### Phase 1 — Internet, Browsers, Frontend, Backend & Databases
- Understood client vs server roles, and that they're separate programs that only share HTTP as a common language.
- Understood DNS's single job (name → IP translation) and that it's uninvolved once the IP is resolved.
- Learned HTTP as a request/response protocol, and the meaning of GET/POST/PUT/DELETE methods.
- Learned the anatomy of a request (method, URL, headers, body) and a response (status code, headers, body).
- Learned the difference between 401 (not authenticated) and 403 (authenticated but forbidden).
- Understood that a backend server is a long-running program that listens continuously, unlike a script that exits.
- Understood that the browser never talks to the database directly — the backend acts as both a server (to the browser) and a client (to the database).
- Traced the full end-to-end flow of a real AskPDF interaction (viewing uploaded PDFs), from DNS resolution to database round-trip to rendered result.

📎 Detailed notes: [notes-phase-1.md](notes-phase-1.md)