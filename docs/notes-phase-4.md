# Phase 4 — MongoDB Fundamentals

## Why a database at all
- Data in JS variables lives only in RAM — lost on server restart/crash.
- A database exists specifically for **persistence**: storing data on disk, surviving restarts, retrievable later.

## SQL vs MongoDB — the real tradeoff (not "MongoDB is better")

**SQL (e.g. PostgreSQL, MySQL):**
- Table-based, fixed columns defined in advance — every row must match the same shape.
- Relationships handled via linking tables (foreign keys) + JOIN queries.
- Strong guarantees around multi-step consistency (**transactions** — e.g. a bank transfer debiting one account and crediting another must both happen or neither happen; formal term: **ACID**).

**MongoDB (document-based):**
- Stores flexible, JSON-like **documents** — can include nested objects/arrays directly (e.g. a PDF document with an embedded `chunks` array) without needing a separate linked table.
- Documents in the same collection are NOT required to share identical fields — no rigid, pre-declared shape enforced by the database itself.

**Decision rule:** the *nature of the data* should drive the choice, not trend.
- SQL fits: strict relationships, multi-step consistency requirements (banking).
- MongoDB fits: naturally nested/hierarchical data, evolving schema, fast prototyping (AskPDF's PDFs/chunks/embeddings).

## MongoDB vocabulary (vs SQL equivalents)
| SQL | MongoDB |
|---|---|
| Database | Database |
| Table | Collection |
| Row | Document |
| Column | Field |

## "Schemaless" — the important nuance
- MongoDB enforces NO structure at the database level by default.
- BUT: in real applications, structure is still enforced at the **application level**, typically via an ODM (Object Document Mapper) — for Node, that's **Mongoose**.
- Correct interview framing: *"MongoDB is schemaless by default — the database itself doesn't enforce document structure — but applications almost always still define a consistent schema at the application layer for predictability, validation, and maintainability. The flexibility is valuable for evolving structure over time, not a license for no structure at all."*

## MongoDB Atlas setup
- Chose Atlas (cloud-hosted) over local install — matches real industry practice (managed DB services), avoids local install friction, directly relevant to later deployment (Phase 19).
- Created free M0 cluster, database user (separate from Atlas login), network access set to allow-from-anywhere for local dev (revisit for production in Phase 19).
- Got connection string in `mongodb+srv://` format.

## Secrets handling — .env + dotenv
- Connection string (contains password) stored in `backend/.env`, which is already covered by `.gitignore` (set up in Phase 3).
- Installed `dotenv` — reads `.env` and populates `process.env` (Node doesn't know about `.env` natively; this is a community convention implemented by the package).
- `dotenv.config()` must run at the very top of `server.js`, before any code that reads `process.env` — otherwise those reads return `undefined`.
- Real mistake caught and fixed: filename must be exactly `.env` (not `atlas-credentials.env` or similar) or `.gitignore` won't match it and it could get committed/leaked.

## Installed & connected Mongoose
```javascript
import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('MongoDB connection error:', err));
```
- Mongoose = ODM sitting on top of MongoDB's raw driver; gives a promise-based connection API + schema enforcement.
- `mongoose.connect()` is asynchronous — returns a Promise and doesn't block. Confirmed via prediction + test: `app.listen()` runs and prints BEFORE the connection's `.then()`/`.catch()` resolves, since connecting happens in the background (event loop / Phase 2 concepts applied directly here).
- Flagged: this creates a real edge case — a request needing the DB could theoretically arrive before the connection finishes. Not solved yet; relevant again once real DB-backed routes exist (Phase 5).

## Real debugging story — DNS SRV lookup failure
- Error: `querySrv ECONNREFUSED _mongodb._tcp.<cluster>.mongodb.net`
- Root cause: `mongodb+srv://` triggers a special DNS **SRV record** lookup (used to discover a cluster's actual set of servers) — NOT a normal "give me an IP" lookup. This is a different DNS query type from Phase 1's basic model.
- The home router's DNS resolver (192.168.1.1) was refusing/mishandling this specific query type — common with cheap consumer routers.
- **This was never a credentials/Atlas/code problem** — connection string, Mongoose code, and Atlas setup were all correct. It was a DNS resolution failure happening before any actual DB communication — direct real-world proof of Phase 1's lesson that DNS failure looks like total failure but is a separate, earlier step.
- Fix: `dns.setServers(['8.8.8.8', '8.8.4.4'])` — tells Node to use Google's public DNS for lookups in this process instead of the router's DNS, which correctly resolves SRV records.
- Scoped understanding: this fix only affects this Node process, not the whole machine. Confirmed reasoning: this workaround would NOT be needed when deployed to a cloud server later (Phase 19), since cloud providers' own DNS infrastructure correctly handles SRV lookups — the problem was router-specific, not SRV-lookups-in-general.

## Mongoose Schemas (introduced, not yet wired into real routes)
```javascript
const pdfSchema = new mongoose.Schema({
  filename: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  pages: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});
const Pdf = mongoose.model('Pdf', pdfSchema);
```
- `required: true` → Mongoose refuses to save a document missing this field (app-level validation MongoDB itself wouldn't provide).
- `default: ...` → auto-fills a value if not provided.
- `mongoose.model('Pdf', pdfSchema)` → produces a usable Model object for create/read/update/delete operations; Mongoose auto-maps `'Pdf'` → `pdfs` as the actual collection name (lowercased + pluralized).
- Deliberately not wired into real routes yet — deferred to Phase 5 alongside the routes/controllers/models folder restructure.
