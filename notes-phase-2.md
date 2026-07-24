# Phase 2 — Node.js Fundamentals

## What Node.js actually is
- Node.js is NOT a programming language — it's a **runtime environment**.
- It takes V8 (Chrome's JavaScript engine) and adds capabilities JS never had in the browser: file system access, networking, ability to listen for HTTP requests.
- This is what allows JavaScript to run outside the browser, as a backend.

## Why Node exists
- JavaScript was originally browser-only (1995) — no file/network access.
- Before Node, backends had to be written in a different language (Java, PHP, Python, etc.) even if the frontend was JS.
- Node lets one language (JS) span both frontend and backend.

## Advantages / Disadvantages / Alternatives
**Advantages:** same language across stack, excellent at concurrent I/O, huge npm ecosystem.
**Disadvantages:** not ideal for CPU-heavy work (complex math, video processing, ML training).
**Alternatives:** Python (Django/Flask/FastAPI), Java (Spring), Ruby (Rails), Go, C# (.NET) — different tradeoffs, none objectively "best." Node fits AskPDF because the frontend is React (same language) and the workload is I/O-heavy (DB calls, AI API calls), not CPU-heavy.

## Single-threaded, non-blocking — the real mechanism
- A single thread does NOT mean "more power" — multithreading can use more CPU cores simultaneously, so it's actually more raw power, not less. (Correcting a common early misconception.)
- The real strength: most backend work isn't computation, it's **waiting** (DB queries, API calls, file reads/writes) — waiting costs a thread nothing if it's delegated away.
- Traditional multi-threaded servers spin up a thread per request, which sits blocked/idle while waiting — expensive at scale.
- Node's single thread never blocks waiting: it delegates slow operations (to libuv/OS-level async mechanisms), immediately moves to the next request, and gets notified via a **callback** when the slow operation finishes.
- **The Event Loop** continuously checks: is the thread free, and is there a completed operation waiting to be handled? It runs queued callbacks as soon as the thread is free.

### Key rule (proven with code, not just theory)
**Synchronous code always runs to completion before the event loop processes anything from the queue — even a 0ms setTimeout.**
- Demonstrated: `console.log` → `setTimeout(fn, 0)` → `console.log` prints in order 1, 3, 2 — the timeout callback is queued and only runs after all synchronous code finishes, no matter how short the delay.
- Confirmed again with a for-loop version: all loop iterations (fully synchronous) run before the queued setTimeout callback, regardless of how many iterations there are.

### Why this matters for AskPDF specifically
- The backend spends most of its time waiting on MongoDB, Gemini API, and Qdrant — almost no CPU computation.
- A single Node thread can juggle many of these waiting operations at once because waiting is free (delegated away), not blocking.
- Where it breaks down: genuinely CPU-heavy work (e.g. heavy PDF processing) *would* block the single thread and stall other requests — this is why such work gets offloaded later (Phase 17, Background Workers).

## Modules — organizing code across files
- Problem: files are isolated by default; code in one file can't use functions/variables from another file without an explicit mechanism.
- **Export** = a file explicitly marking what it's willing to share.
- **Import** = a file explicitly pulling in what another file exported.
- Two systems in Node:
  - **CommonJS** (original): `require()` / `module.exports`
  - **ES Modules** (modern standard): `import` / `export`
- AskPDF will use ES Modules — matches the syntax used in React too, and is the modern standard. CommonJS (`require`) still appears constantly in older tutorials/legacy code, so it's worth recognizing even if not used here.

## npm — Node Package Manager
- Problem: most backend needs (HTTP handling, DB connections, password hashing, etc.) are already solved well by others — no need to rewrite from scratch.
- npm downloads and manages these pre-written **packages/libraries** from a public registry.
- `npm install express` → downloads Express and makes it available to the project.

### Key files
- **`package.json`** — project manifest; lists dependencies and version ranges (e.g. `^4.18.2` = this version or compatible newer ones). The "ingredient list."
- **`package-lock.json`** — records the *exact* versions actually installed, ensuring identical behavior across every machine (dev, teammate, production).
- **`node_modules/`** — where downloaded packages physically live. Never edited by hand.

### Why node_modules is never committed to Git (but package.json/package-lock.json are)
1. **Size** — can reach hundreds of MB even for small projects; bloats repo, slows clones.
2. **Derived, regeneratable data** — node_modules is what you get from running `npm install` against package.json/package-lock.json. Committing it is redundant (like committing a compiled binary alongside source code) and risks drifting out of sync. package.json/package-lock.json are the real source of truth — anyone cloning the repo just runs `npm install` to regenerate a correct, guaranteed-matching node_modules locally.
