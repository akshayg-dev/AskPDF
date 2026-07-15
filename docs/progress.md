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
