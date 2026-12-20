# AskPDF

AskPDF lets users upload PDFs and ask questions grounded in their contents. The backend extracts and chunks PDFs asynchronously, indexes embeddings in Qdrant, and returns cited answers from Gemini.

## Stack

- Node.js 24, Express, MongoDB/Mongoose
- Redis/BullMQ for document processing
- Qdrant for vector search and Gemini for embeddings and answers
- React, Vite and React Router frontend

## Local setup

1. Configure MongoDB and a Gemini API key.
2. Start Redis and Qdrant from the repository root:

   ```sh
   docker compose up -d
   ```

3. Copy `backend/.env.example` to `backend/.env` and set the secrets and service URLs.
4. Install and start the backend:

   ```sh
   cd backend
   npm ci
   npm run dev
   ```

5. In a second terminal, configure and start the frontend:

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

The frontend defaults to `http://localhost:5173` and calls the backend at `http://localhost:3000`. Set `VITE_API_URL` in `frontend/.env` when the backend uses another origin.

The API defaults to `http://localhost:3000`. `GET /health` checks the process; `GET /ready` checks MongoDB and BullMQ. PDF uploads use multipart field `pdf` and accept up to 10 files at `POST /api/documents` (also available at `POST /api/upload`). Authenticated document routes are under `/api/documents`; authentication routes are under `/api/auth`; chat routes are under `/api/chat`. Send access tokens as `Authorization: Bearer <token>`. Browser clients must send credentialed requests for refresh-cookie handling, and `/api/auth/refresh` requires an allowed `Origin`.

## Checks

From `backend/`, run:

```sh
npm test
npm run check
npm audit
```

PDFs are stored under `backend/uploads` by default. Deployments with ephemeral disks need persistent storage. MongoDB is configured separately; Compose starts only Redis and Qdrant.
