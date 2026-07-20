# Phase 1 — How the Internet, Browsers, Frontend, Backend, and Databases Work Together

## 1. Client vs Server
- **Client** = the program making a request (e.g. the browser, or our React app running in it).
- **Server** = the program that receives requests, does work, and sends back a response (e.g. our Node/Express backend).
- Client and server are separate programs, often on separate machines, that only know how to talk via a shared protocol (HTTP).

## 2. DNS — Domain Name System
- DNS's only job: translate a human-friendly domain name (askpdf.com) into a numeric IP address.
- DNS is not involved in the actual request/response conversation — its job is finished the moment it hands back the IP.
- If DNS goes down, servers still work fine — they just can't be *found* by name (a real, famous category of outage).
- Browsers/OS cache DNS lookups so repeated visits don't re-resolve every time.

## 3. HTTP — the protocol
- HTTP = the agreed-upon format client and server use to communicate.
- Fundamentally a **request → response** cycle. The server never pushes data on its own in the basic model — it only responds to requests (WebSockets are a special exception, relevant later for the chat feature).
- **HTTP Methods** signal intent:
  - GET — retrieve data, no side effects (safe/idempotent)
  - POST — send new data, create something
  - PUT/PATCH — update existing data
  - DELETE — remove data
- GET requests should never change server state — this is why browsers warn on re-submitting POST forms but not GET requests.

## 4. Anatomy of a Request/Response
**Request:**
- Method (GET/POST/etc.)
- URL/Path (e.g. `/api/pdfs`)
- Headers (metadata — auth tokens, content type)
- Body (actual data being sent — empty for GET, populated for POST)

**Response:**
- Status code (200 = success, 401 = not authenticated, 403 = authenticated but forbidden, 404 = not found, 500 = server error)
- Headers (metadata about the response)
- Body (actual data returned)

**401 vs 403:**
- 401 = server doesn't know who you are (not authenticated)
- 403 = server knows who you are, but you're not allowed (authenticated but unauthorized)

## 5. The backend is just a long-running program
- Unlike a script that runs and exits, a server starts up and deliberately stays alive, listening for incoming requests indefinitely.
- Running `node server.js` won't return control to the terminal — that's correct behavior, not a hang.

## 6. Where the database fits in
- The browser/client NEVER talks to the database directly.
- The backend server plays a dual role: it's a **server** to the browser, and simultaneously a **client** to the database.
- Full request flow example (fetching a user's PDF list):
  1. Browser → GET request → Server
  2. Server (acting as client) → query → MongoDB
  3. MongoDB → results → Server
  4. Server → HTTP response (200, PDF data in body) → Browser

## Full end-to-end trace (user opens AskPDF and views their PDFs)
1. User types askpdf.com → browser checks DNS cache, resolves domain to IP if not cached.
2. Browser opens connection to that IP, sends HTTP request(s) to load the page.
3. User clicks "view uploaded PDFs" → browser sends GET /api/pdfs request (empty body).
4. Backend server receives the request, queries MongoDB for that user's PDFs.
5. MongoDB returns the matching records to the server.
6. Server responds to the browser: status 200, body containing the PDF list as JSON.
7. Browser renders the PDF list on screen.
