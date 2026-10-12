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

---

### Phase 2 — Node.js Fundamentals
- Understood Node.js precisely as a runtime environment (not a language) — V8 + extra capabilities like file/network access.
- Understood why Node exists: lets JS run outside the browser, unifying frontend/backend language.
- Corrected a key misconception: single-threaded isn't about "more power" — it's about never wasting thread time on waiting (I/O delegation), while multithreading is about using more CPU cores.
- Proved the event loop's core rule with real code: synchronous code always runs to completion before the event loop processes the queue, even a 0ms setTimeout.
- Connected this directly to AskPDF: the backend is I/O-heavy (MongoDB, Gemini, Qdrant calls), which is exactly what Node is strong at; identified CPU-heavy work as the case where this breaks down (relevant later for background workers).
- Learned modules — import/export, ES Modules vs CommonJS, and that AskPDF will use ES Modules.
- Learned npm, package.json, package-lock.json, and why node_modules is never committed to Git (size + it's derived/regeneratable data).

📎 Detailed notes: [notes-phase-2.md](notes-phase-2.md)

---

### Phase 3 — Express Fundamentals
- Understood why Express exists over raw Node `http` (removes routing/header/parsing boilerplate).
- Set up the real backend/ project folder (monorepo pattern), initialized package.json with `"type": "module"`, installed Express.
- Built and ran a real Express server — first GET route, confirmed the "server hangs = it's correctly listening" behavior from Phase 1/2.
- Added multiple routes including method-based routing on the same path (GET vs POST /api/pdfs).
- Learned middleware via `express.json()`, and discovered firsthand that it fails silently on bad/missing JSON rather than crashing — leading to a real bug (false 201 with undefined data) that was fixed with manual route-level validation (400 Bad Request).
- Tested everything for real using Postman — GET, POST with valid data, POST with missing/wrong fields.
- Previewed the routes-vs-controllers separation pattern (correctly identified by reasoning it through independently), deliberately deferred to Phase 5.

📎 Detailed notes: [notes-phase-3.md](notes-phase-3.md)

---

### Phase 4 — MongoDB Fundamentals
- Understood the real, honest tradeoff between SQL and MongoDB (data nature drives the choice — not trend), using a banking transaction example to reason through when SQL's transactional guarantees actually matter.
- Learned MongoDB vocabulary (database/collection/document/field) and the precise, interview-correct framing of "schemaless" (no DB-level enforcement, but application-level structure via Mongoose is still standard practice).
- Set up a real MongoDB Atlas cluster (cloud-hosted, matching real industry practice).
- Learned and correctly implemented secrets handling via `.env` + `dotenv`, including catching a real filename mistake before it could leak credentials to GitHub.
- Installed and connected Mongoose; confirmed asynchronous connection behavior firsthand by correctly predicting execution order (server starts listening before the DB connection promise resolves).
- Hit and correctly diagnosed a real DNS SRV lookup failure (`ECONNREFUSED`/`querySrv`) — identified it as a router-level DNS issue rather than a credentials/code problem, fixed it with `dns.setServers()`, and correctly reasoned that this fix would be unnecessary once deployed to a cloud server later.
- Learned Mongoose Schemas and Models — defining required fields, defaults, and how this bridges MongoDB's raw flexibility with predictable application code.

📎 Detailed notes: [notes-phase-4.md](notes-phase-4.md)

---

### Phase 5 — Building Real Backend APIs
- Restructured backend into models/routes/controllers (industry-standard separation), replacing the everything-in-server.js approach from Phase 3.
- Built a real Mongoose model (Pdf.js) with `{ timestamps: true }` for automatic createdAt/updatedAt tracking.
- Learned async/await precisely, connecting it directly back to Phase 2's event loop — confirmed that `await` pauses only the specific function, not the whole Node process, and corrected a misconception about "worker threads" handling DB calls (it's genuine network I/O, not local parallel work).
- Built full CRUD (Create, Read, Update, Delete) operations in a real controller, including deliberate manual validation for precise error responses vs. relying on generic try/catch.
- Learned route parameters (`req.params`) vs request body (`req.body`) — used `:id` in PUT/DELETE routes to identify specific resources.
- Debugged a real case-sensitivity bug (`express.router()` vs `express.Router()`) independently by reading the error message.
- Verified the entire CRUD loop end-to-end against real MongoDB Atlas data (not just server responses) — POST, GET, PUT, and DELETE all independently confirmed in Atlas's dashboard, proving genuine persistence.

📎 Detailed notes: [notes-phase-5.md](notes-phase-5.md)

---

### Phase 6 — File Upload System
- Understood why `express.json()` can't handle file uploads (`multipart/form-data` vs JSON) and installed Multer to handle it properly.
- Configured disk storage with unique, collision-resistant filenames and a `fileFilter` restricting uploads to PDFs only — with an honest discussion of disk storage being a learning-phase choice, not necessarily production-correct (flagged for revisit at deployment).
- Traced and confirmed the exact middleware execution order for `upload.single('pdf')` running before the controller.
- Built the real upload endpoint, storing Multer's generated filename in MongoDB as a pointer to the file on disk — verified end-to-end with a real PDF: file on disk, DB record, and filename all correctly cross-referenced.
- Found and fixed a real bug by deliberately testing the failure path (non-PDF upload): an unhandled Multer error was producing a raw 500 HTML crash page instead of a clean 400. Diagnosed why `try/catch` in the controller couldn't catch it (error occurs earlier, inside Multer's own middleware) and fixed it with Express's 4-parameter error-handling middleware — now protecting the entire app, not just this route.

### Phase 7 — PDF Processing
- Integrated the `pdf-parse` package to extract raw text from uploaded PDF buffers.
- Encountered and debugged a deep architectural clash between modern Node v24 ES Modules (`"type": "module"`) and legacy CommonJS packages (`require`).
- Successfully bypassed a documented bug in `pdf-parse`'s main `index.js` export by using `createRequire` to directly target the internal library file (`pdf-parse/lib/pdf-parse.js`).
- Utilized the native Node `fs` (File System) module to read the uploaded file from the disk into a binary buffer.
- Corrected a MongoDB connection string routing issue where Mongoose defaulted to a `test` database; successfully routed the text payload and metadata to the `askpdf` database.
- Confirmed end-to-end extraction and persistence in MongoDB Atlas.

📎 Detailed notes: [notes-phase-7.md](notes-phase-7.md)
