# Phase 6 — File Upload System

## Why express.json() can't handle file uploads
- PDFs are binary data, not text — can't be cleanly represented as JSON without wasteful encoding (e.g. Base64, ~33% size inflation).
- Browsers/HTTP use a separate content type for this: `multipart/form-data` — splits the request body into multiple distinct parts (text fields + raw file bytes), separated by boundary markers.
- `express.json()` doesn't recognize this content type and does nothing — same silent-failure pattern as Phase 3's malformed JSON case, different trigger.

## Multer
- The standard Express middleware for handling `multipart/form-data`.
- Gives the route handler: `req.file`/`req.files` (file metadata + content) and `req.body` (any non-file text fields, parsed normally).

## Storage strategy
- Two options: memory storage (RAM, Buffer, no disk) vs disk storage (saved to a real folder, path returned).
- Chose **disk storage** for this learning phase — simpler to verify/debug directly.
- Flagged for later: permanent disk storage on a production server is often problematic (ephemeral/temporary disks on cloud platforms — files can vanish on redeploy). Real apps typically use cloud file storage (e.g. AWS S3) in production. Disk storage here is the right *learning* choice, not necessarily the right *production* choice.

## middleware/upload.js
```javascript
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});

function fileFilter(req, file, cb) {
  if (file.mimetype === 'application/pdf') cb(null, true);
  else cb(new Error('Only PDF files are allowed'), false);
}

const upload = multer({ storage, fileFilter });
```
- `destination`/`filename` — Node `cb(error, result)` callback convention.
- Unique filenames via `Date.now()` prefix — prevents different users' same-named files (e.g. two `resume.pdf`) from overwriting each other on disk. Noted as "virtually guaranteed" not absolute — real production systems often use UUIDs for true collision-proof uniqueness; timestamp approach is a reasonable practical solution, not a mathematically perfect one.
- `fileFilter` — rejects any file where `mimetype !== 'application/pdf'`, preventing arbitrary file types (executables, videos, etc.) from being accepted.
- `uploads/` added to `.gitignore` — uploaded files are user data, not source code; same category of reasoning as `node_modules` (don't commit) but different underlying reason (generated user content vs. regeneratable dependencies).

## Wiring into the route
```javascript
router.post('/upload', upload.single('pdf'), uploadPdf);
```
- `upload.single('pdf')` used as middleware — runs BEFORE the controller. `'pdf'` must match the field name the client uses when sending the file.
- Confirmed and traced precisely: `express.json()` (global, no-ops on multipart) → route match → `upload.single('pdf')` (parses file, saves to disk, populates `req.file`/`req.body`) → `uploadPdf` controller runs only after Multer fully finishes.
- Key principle: Express middleware runs in the exact order listed in the route definition, each one calling `next()` internally before the next one runs (Multer does this automatically once done).

## controllers/pdfController.js — uploadPdf
```javascript
export async function uploadPdf(req, res) {
  if (!req.file) return res.status(400).json({ error: 'No PDF file uploaded' });
  const newPdf = await Pdf.create({
    filename: req.file.filename,   // Multer-generated unique name, NOT original name
    uploadedBy: req.body.uploadedBy,
    pages: 0
  });
  res.status(201).json(newPdf);
}
```
- Stores `req.file.filename` (the generated unique name) in MongoDB — NOT the file's raw bytes.
- **Key architectural pattern**: the database stores a reference/pointer (filename) to where the real file lives on disk — it does not store the file itself. Databases are inefficient at storing large binary blobs; the standard pattern is store the file where suited for files, store a pointer to it in the database. This is what enables Phase 7 (look up DB record → use filename to find the file on disk → extract its text).

## Full end-to-end verification (real PDF, not just JSON test data)
- Uploaded an actual real PDF via Postman form-data (file field `pdf` + text field `uploadedBy`).
- Confirmed simultaneously across three layers: Postman response (201, correct generated filename), physical disk (`backend/uploads/` — file present, valid, openable/renderable, not corrupted), and MongoDB Atlas (record's `filename` field exactly matches the file on disk — DB and filesystem in sync via shared filename).

## Real bug found and fixed — unhandled Multer error
- Tested the negative path deliberately: uploaded a non-PDF file (PNG) to verify `fileFilter` actually rejects it.
- `fileFilter` DID correctly reject it, but the response was a raw `500 Internal Server Error` with an ugly HTML stack trace dump, not a clean `400`.
- **Root cause**: `cb(new Error(...), false)` in Multer's fileFilter is an error occurring INSIDE Multer's own middleware, BEFORE the controller ever runs. Controller-level `try/catch` blocks only catch errors happening inside that specific function — they never got a chance to handle this. With nothing catching it, Express fell back to its own default, unhelpful error page.
- **Fix**: added centralized Express error-handling middleware — a special middleware signature with exactly FOUR parameters (`err, req, res, next`), placed after all routes in server.js:
```javascript
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(400).json({ error: err.message });
});
```
- Express specifically detects the 4-parameter signature and treats it as an error handler — any earlier middleware/route calling `next(err)` (or, like Multer, passing an error through its own callback) gets routed straight to this handler, skipping normal middleware/routes.
- Re-tested after the fix: confirmed clean `400 Bad Request` with proper JSON `{"error": "Only PDF files are allowed"}` — no more HTML crash dump.
- Real lesson: this single addition now protects the ENTIRE app from unhandled errors anywhere in the request chain, not just this one Multer case — standard, essential pattern in production Express apps.
