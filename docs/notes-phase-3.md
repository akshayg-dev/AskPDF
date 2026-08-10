# Phase 3 — Express Fundamentals

## Why Express exists
- Raw Node's `http` module requires manually checking `req.method`/`req.url` via if/else chains, manually setting headers/status codes, manually parsing body data.
- This becomes unmaintainable fast as the number of routes grows (AskPDF will eventually have 15-20+ routes).
- Express is a minimal, unopinionated framework built on top of Node's `http` module that provides structured routing (`app.get`, `app.post`, etc.) and a middleware system, removing this boilerplate while still being the same underlying HTTP model from Phase 1.

## Alternatives
- Fastify (newer, faster, more structure out of the box)
- NestJS (full opinionated framework, Angular-inspired, built on Express/Fastify)
- Koa (same creators as Express, more minimal core)
- Chose Express: most widely used, unopinionated (good for learning fundamentals), directly builds on raw HTTP concepts already understood.

## Project setup
- `backend/` is its own folder inside the AskPDF repo, separate from `frontend/` (to be created later) — this pattern (multiple related projects in one repo) is called a **monorepo**.
- `npm init -y` → creates `package.json` with defaults.
- Added `"type": "module"` to package.json manually — tells Node to treat all `.js` files as ES Modules, enabling `import`/`export` syntax (without this, Node defaults to CommonJS and `import` would throw an error).
- `npm install express` → downloaded Express + 66 other packages it depends on internally, created `node_modules/`, updated `package.json` dependencies, created `package-lock.json` with exact resolved versions + integrity hashes.

## First server (server.js)
```javascript
import express from 'express';
const app = express();
const PORT = 3000;

app.use(express.json());

app.get('/', (req, res) => {
  res.send('AskPDF backend is alive!');
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
```

- `express()` → returns the **application object** (`app`) — the central object everything (routes, config) is built on.
- `app.listen(PORT, callback)` → starts the server and keeps it running indefinitely (doesn't return control to the terminal — this is correct, expected behavior, not a hang), consistent with Phase 1's "server is a long-running program" concept. Callback runs once, after the server successfully starts.
- `app.get(path, handler)` → defines a route: given HTTP method + path, run this function. `req`/`res` are the same request/response objects from Phase 1's anatomy lesson.
- `res.send(...)` → Express's shortcut for building and sending a response (defaults to status 200).
- `localhost` → special hostname meaning "this machine," resolves instantly to `127.0.0.1` with NO DNS lookup involved — the one case where DNS is skipped entirely.

## Multiple routes + POST
```javascript
app.get('/api/pdfs', (req, res) => {
  res.json([{ id: 1, filename: 'resume.pdf' }, { id: 2, filename: 'notes.pdf' }]);
});

app.post('/api/pdfs', (req, res) => {
  if (!req.body || !req.body.pdf) {
    return res.status(400).json({ error: 'Missing "pdf" field in request body' });
  }
  res.status(201).json({ message: 'PDF received', data: req.body });
});
```
- Same path (`/api/pdfs`), different HTTP methods → Express treats these as two completely separate routes. This is exactly why the HTTP method matters (Phase 1).
- `res.json(...)` → like `res.send()`, but for JSON specifically; auto-sets `Content-Type: application/json` header.
- `res.status(201)` → 201 = "Created," the more precise code for a successful POST that created a resource, vs. generic 200.
- `res.status(400)` → 400 Bad Request, correct code for "client sent something unusable" — distinct from 401 (not authenticated) / 403 (authenticated but forbidden) from Phase 1.
- `return` before `res.status(400)...` matters — without it, execution continues into the rest of the function and would attempt to send a second response, which Express doesn't allow (throws an error).

## Middleware — `express.json()`
- Middleware = a function that runs between the incoming request and the route handler, typically to process/transform the request first.
- `app.use(express.json())` (no path = applies to every incoming request) → parses JSON request bodies and attaches the result to `req.body`. Without it, `req.body` is `undefined` even for valid JSON.

### Key lesson: middleware fails silently by design
- Tested: malformed JSON (single quotes instead of double quotes — invalid JSON syntax) → `express.json()` did NOT crash the server, it silently left `req.body` as `undefined` and let the route handler run anyway.
- Same silent-`undefined` behavior for a genuinely empty body.
- **Why this is by design, not a bug:** middleware doesn't know what any given route considers "valid" — a GET route may not care about the body at all, so crashing globally would be wrong. It's the route handler's own responsibility to validate what it actually received and respond appropriately (e.g. 400) if it's missing/wrong. This is a real, common bug category: without route-level validation, a request with bad/missing data can still result in a false "success" response.
- Confirmed via testing: a route without validation returned `201 Created` even with `data: undefined`. Added manual validation to fix this — tested and confirmed via Postman, correctly returns `400 Bad Request` with a clear error message for both a missing body and a wrong field name (`"pf"` instead of `"pdf"`).

## Routes vs Controllers (preview, not yet implemented)
- Currently: route path + method + logic all live together inline in `server.js`. Fine for a couple routes, becomes unmaintainable at scale.
- Real-world pattern: separate **routes** (just declare which URL+method maps to which function — a table of contents) from **controllers** (the actual logic — validation, DB calls, response-building — organized by feature, e.g. `pdfController.js`).
- Deliberately NOT introducing this yet — waiting until Phase 5 when enough real routes exist that the mess becomes self-evident and the refactor is obviously justified rather than arbitrary.

## Testing with Postman
- Used Postman to manually send GET and POST requests (no frontend exists yet to click buttons).
- Confirmed GET `/api/pdfs` → 200 OK with JSON array.
- Confirmed POST `/api/pdfs` → 201 Created with echoed data (valid input), 400 Bad Request (missing/wrong field).