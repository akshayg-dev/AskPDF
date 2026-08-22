# Phase 5 — Building Real Backend APIs

## Why restructure into models/routes/controllers
- `server.js` was accumulating Express setup, middleware, DB connection, AND all route logic in one file — fine for 2-3 routes, unmaintainable once real CRUD operations (with validation, DB calls, error handling) are added.
- Core principle: each file should have **one reason to change**.
  - `models/` — Mongoose schemas (the shape of data)
  - `routes/` — declares which URL+method maps to which controller function (a table of contents, no real logic)
  - `controllers/` — actual logic: validation, DB calls via models, response building
- Naming convention: model files capitalized (`Pdf.js` — represents a "class-like" thing), controller/route files lowercase (collections of functions).

## models/Pdf.js
```javascript
const pdfSchema = new mongoose.Schema({
  filename: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  pages: { type: Number, default: 0 },
}, { timestamps: true });

const Pdf = mongoose.model('Pdf', pdfSchema);
export default Pdf;
```
- `{ timestamps: true }` — Mongoose automatically manages `createdAt` AND `updatedAt` (updates `updatedAt` on every save) — more complete than the earlier manual `Date.now` default from Phase 4.
- Confirmed via testing: `updatedAt` genuinely changes on update while `createdAt` stays fixed.

## async/await — new concept, tied directly to Phase 2's event loop
- `mongoose` query methods (`.create()`, `.find()`, etc.) are asynchronous — they return Promises, same underlying mechanism as `.then()/.catch()` from Phase 4.
- `await` pauses execution of ONLY the specific `async` function it's inside — NOT the entire Node process/thread. The main thread is freed to handle other incoming requests during that pause (confirmed via reasoning through a two-simultaneous-requests scenario).
- `await` requires `async` because a non-async function is expected to run start-to-finish without interruption — `async` is what grants a function permission to pause and resume.
- Correction made: the pause during a DB call is NOT filled by a "worker thread" — it's genuine network I/O (data traveling to/from Atlas's servers), not local CPU work being done in parallel. `async/await` is just cleaner syntax over the same Promise/event-loop mechanism already understood — nothing fundamentally new under the hood.
- `try/catch` required around `await` calls — without it, an uncaught error from a failed DB call could crash the entire Node process (one thread, one process).

## controllers/pdfController.js — full CRUD
- **createPdf**: validates required fields manually (in addition to Mongoose's `required: true`) to return a precise `400` with a clear message, rather than relying on the generic `try/catch` → vague `500`. Deliberate pattern: catch predictable problems explicitly; let `try/catch` handle the unpredictable.
- **getAllPdfs**: `Pdf.find()` with no arguments returns every document in the collection as an array.
- **updatePdf**: `Pdf.findByIdAndUpdate(req.params.id, req.body, { new: true })` — `{ new: true }` returns the document AFTER update (default behavior returns the pre-update version).
- **deletePdf**: `Pdf.findByIdAndDelete(req.params.id)` — returns the deleted document (or null/undefined if not found, handled with a 404).
- New concept: **`req.params`** vs **`req.body`** — route parameters (`:id` in the URL path, e.g. `/api/pdfs/:id`) are data embedded in the URL itself, extracted automatically by Express into `req.params`. Distinct from `req.body` (data sent in the request payload). Used because DELETE/PUT need to identify *which* resource, not send new data about it.

## routes/pdfRoutes.js
```javascript
const router = express.Router();
router.post('/', createPdf);
router.get('/', getAllPdfs);
router.put('/:id', updatePdf);
router.delete('/:id', deletePdf);
export default router;
```
- `express.Router()` — a self-contained, independent routing instance, pluggable into the main app later. This file doesn't know or care about its own base URL (`/api/pdfs`) — that's decided where it's mounted, not here (separation of concerns).
- Real debugged typo: `express.router()` (lowercase) → `TypeError: express.router is not a function`. JavaScript is case-sensitive; `Router` is the actual constructor Express exposes. Self-corrected by reading the error precisely.

## server.js — final wiring
```javascript
app.use('/api/pdfs', pdfRoutes);
```
- This line is where the base path is actually decided — `router.post('/')` inside pdfRoutes.js becomes `POST /api/pdfs` from the outside.

## End-to-end verification (real proof, not just "it printed success")
- POST → 201, real MongoDB-generated `_id`, `createdAt`/`updatedAt` present.
- GET → 200, array containing the created document.
- Verified independently in Atlas's Browse Collections UI — confirms data is genuinely persisted, not just held in server memory (a restart wouldn't lose it).
- PUT → 200 (not 201 — update to an existing resource, not creation of a new one), same `_id`, `createdAt` unchanged, `updatedAt` refreshed. Verified in Atlas.
- DELETE → 200, deleted document echoed back in response. Verified in Atlas: collection shows 0 documents after.
- Full CRUD (Create, Read, Update, Delete) now built and personally verified against a real cloud database through a properly structured Express backend.
