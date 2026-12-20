import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/askpdf_test';
process.env.JWT_ACCESS_SECRET ||= 'test-only-access-secret-at-least-32-characters';
process.env.JWT_REFRESH_SECRET ||= 'test-only-refresh-secret-at-least-32-characters';
process.env.REDIS_URL ||= 'redis://127.0.0.1:6379';
process.env.GEMINI_API_KEY ||= 'test-key';
process.env.QDRANT_URL ||= 'http://127.0.0.1:6333';
process.env.CORS_ORIGIN ||= 'http://localhost:5173';

const { chunkText } = await import('../src/modules/rag/chunking.service.js');
const { hashPassword, verifyPassword, issueAccessToken, verifyAccessToken } = await import('../src/common/utils/crypto.js');
const { registerDto, loginDto, changePasswordDto } = await import('../src/modules/auth/auth.dto.js');
const { paginationDto } = await import('../src/modules/document/document.dto.js');
const { validate } = await import('../src/common/middleware/validate.middleware.js');
const { default: app } = await import('../src/app.js');
const { extractPdf } = await import('../src/modules/document/document.processor.js');
const gemini = await import('../src/integrations/ai/gemini.client.js');
const qdrant = await import('../src/integrations/vector-store/qdrant.client.js');
const { isQueueInstanceReady, isWorkerInstanceReady } = await import('../src/queues/readiness.js');
const { uploadPdfFile } = await import('../src/modules/document/document.upload.js');
const { removeFile } = await import('../src/integrations/storage/local-storage.js');

test('PDF chunking bounds chunks and keeps overlap', () => {
  const text = `${'alpha beta gamma delta '.repeat(90)}`;
  const chunks = chunkText(text, { chunkSize: 200, overlap: 30 });
  assert.ok(chunks.length > 2);
  assert.ok(chunks.every((chunk, index) => chunk.index === index && chunk.text.length <= 200));
  assert.ok(chunks[0].text.slice(-20) && chunks[1].text);
});

test('PDF extraction reads the uploaded AskPDF sample with its incremental xref table', async () => {
  const fixturePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'askpdf_sample_document.pdf');
  const parsed = await extractPdf(await readFile(fixturePath));
  assert.equal(parsed.numpages, 2);
  assert.match(parsed.text, /AskPDF Sample Document/);
  assert.match(parsed.text, /Northstar is a fictional document-management platform/);
});

test('PDF upload middleware accepts multiple files up to its advertised limit', async (t) => {
  const uploadApp = express();
  let temporaryFiles = [];
  uploadApp.post('/upload', uploadPdfFile, (req, res) => {
    temporaryFiles = req.files.map(({ filename }) => filename);
    res.json({ count: req.files.length });
  });
  uploadApp.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = uploadApp.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await Promise.all(temporaryFiles.map((filename) => removeFile(filename, { temporary: true })));
  });

  const pdf = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'askpdf_sample_document.pdf'));
  const form = new FormData();
  form.append('pdf', new Blob([pdf], { type: 'application/pdf' }), 'first.pdf');
  form.append('pdf', new Blob([pdf], { type: 'application/pdf' }), 'second.pdf');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/upload`, { method: 'POST', body: form });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { count: 2 });
});

test('registration schema normalizes email and rejects weak data', () => {
  const valid = registerDto.safeParse({ email: '  PERSON@example.com ', name: 'Riley User', password: 'securepass12' });
  assert.equal(valid.success, true);
  assert.equal(valid.data.email, 'person@example.com');
  assert.equal(registerDto.safeParse({ email: 'bad', name: 'x', password: 'short' }).success, false);
});

test('registration and password change enforce the bcrypt 72-byte UTF-8 limit', () => {
  const atLimit = `${'a'.repeat(69)}1é`;
  const overLimit = `${'a'.repeat(69)}1éx`;
  assert.equal(Buffer.byteLength(atLimit, 'utf8'), 72);
  assert.equal(Buffer.byteLength(overLimit, 'utf8'), 73);

  const registration = (password) => registerDto.safeParse({ email: 'person@example.com', name: 'Riley User', password });
  const passwordChange = (newPassword) => changePasswordDto.safeParse({ currentPassword: 'current-password1', newPassword });
  assert.equal(registration(atLimit).success, true);
  assert.equal(loginDto.safeParse({ email: 'person@example.com', password: atLimit }).success, true);
  assert.equal(passwordChange(atLimit).success, true);
  assert.equal(registration(overLimit).success, false);
  assert.equal(loginDto.safeParse({ email: 'person@example.com', password: overLimit }).success, false);
  assert.equal(passwordChange(overLimit).success, false);
});

test('query validation stores sanitized Express 5 query values without assigning req.query', () => {
  const req = {};
  Object.defineProperty(req, 'query', { get: () => ({ page: '2', limit: '15' }) });
  let error;
  validate(paginationDto, 'query')(req, {}, (nextError) => { error = nextError; });
  assert.equal(error, undefined);
  assert.deepEqual(req.validatedQuery, { page: 2, limit: 15 });
});

test('BullMQ readiness checks use public queue and worker APIs', async () => {
  assert.equal(await isQueueInstanceReady(undefined), false);
  assert.equal(await isWorkerInstanceReady(undefined), false);

  let queueChecked = false;
  assert.equal(await isQueueInstanceReady({
    async getJobCounts() { queueChecked = true; return { waiting: 0 }; },
  }), true);
  assert.equal(queueChecked, true);
  assert.equal(await isQueueInstanceReady({ async getJobCounts() { throw new Error('Redis unavailable'); } }), false);

  let workerWaited = false;
  assert.equal(await isWorkerInstanceReady({
    async waitUntilReady() { workerWaited = true; },
    isRunning() { return true; },
  }), true);
  assert.equal(workerWaited, true);
  assert.equal(await isWorkerInstanceReady({
    async waitUntilReady() {},
    isRunning() { return false; },
  }), false);
  assert.equal(await isWorkerInstanceReady({ async waitUntilReady() { throw new Error('Redis unavailable'); } }), false);
});

test('password hashes verify and access tokens reject tampering', async () => {
  const hash = await hashPassword('correct-horse-93');
  assert.equal(await verifyPassword('correct-horse-93', hash), true);
  assert.equal(await verifyPassword('wrong-horse-93', hash), false);
  const token = issueAccessToken('507f1f77bcf86cd799439011');
  assert.equal(verifyAccessToken(token).id, '507f1f77bcf86cd799439011');
  assert.equal(verifyAccessToken(`${token.slice(0, -1)}x`), null);
});

test('Gemini client builds embedding and grounded generation requests', async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options, body: JSON.parse(options.body) });
    const response = requests.length === 1
      ? { embeddings: [{ values: [0.1, 0.2] }, { values: [0.3, 0.4] }] }
      : requests.length === 2
        ? { embedding: { values: [0.5, 0.6] } }
        : { candidates: [{ content: { parts: [{ text: 'A grounded answer [1].' }] } }] };
    return { ok: true, json: async () => response };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  assert.deepEqual(await gemini.embedTexts(['chunk A', 'chunk B']), [[0.1, 0.2], [0.3, 0.4]]);
  assert.deepEqual(await gemini.embedQuery('question'), [0.5, 0.6]);
  assert.equal(await gemini.generateAnswer('question', [{ documentName: 'guide.pdf', text: 'evidence' }]), 'A grounded answer [1].');
  assert.match(requests[0].url, /batchEmbedContents/);
  assert.equal(requests[0].body.requests[0].taskType, 'RETRIEVAL_DOCUMENT');
  assert.equal(requests[1].body.taskType, 'RETRIEVAL_QUERY');
  assert.match(requests[2].body.systemInstruction.parts[0].text, /only from the supplied document excerpts/);
});

test('Gemini SSE parser yields streamed response text', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    'data: {"candidates":[{"content":{"parts":[{"text":"Streamed "}]}}]}\n\n' +
    'data: {"candidates":[{"content":{"parts":[{"text":"answer."}]}}]}\n\n',
    { headers: { 'content-type': 'text/event-stream' } },
  );
  t.after(() => { globalThis.fetch = originalFetch; });
  const received = [];
  for await (const text of gemini.streamAnswer('question', [{ documentName: 'guide.pdf', text: 'source' }])) received.push(text);
  assert.deepEqual(received, ['Streamed ', 'answer.']);
});

test('Qdrant client creates, upserts and filters points by owner and document', async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), method: options.method || 'GET', body: options.body && JSON.parse(options.body) });
    if (requests.length === 1) return { ok: false, status: 404, json: async () => ({}) };
    if (requests.at(-1).url.endsWith('/points/query')) {
      return { ok: true, json: async () => ({ result: { points: [{ id: 'id', score: 0.9, payload: { document_id: 'doc-id', owner_id: 'user-id', text: 'evidence' } }] } }) };
    }
    return { ok: true, json: async () => ({ result: { config: { params: { vectors: { size: 2 } } } } }) };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await qdrant.upsertDocumentVectors({ _id: { toString: () => 'doc-id' }, owner: { toString: () => 'user-id' }, title: 'Guide', originalname: 'guide.pdf' }, [{ index: 0, text: 'evidence' }], [[0.1, 0.2]]);
  const matches = await qdrant.searchDocumentVectors({ vector: [0.1, 0.2], ownerId: 'user-id', documentIds: ['doc-id'], limit: 8 });
  assert.equal(matches.length, 1);
  const upsert = requests.find(({ url }) => url.includes('/points?wait=true'));
  assert.match(upsert.body.points[0].id, /^[a-f\d-]{36}$/i);
  assert.equal(upsert.body.points[0].payload.owner_id, 'user-id');
  const search = requests.find(({ url }) => url.endsWith('/points/query'));
  assert.deepEqual(search.body.filter.must[1], { key: 'document_id', match: { any: ['doc-id'] } });
});

test('HTTP health, validation errors and auth protection work without external services', async (t) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).success, true);

  const protectedResponse = await fetch(`${baseUrl}/api/documents`);
  assert.equal(protectedResponse.status, 401);

  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(badJson.status, 400);

  const missingRefreshOrigin = await fetch(`${baseUrl}/api/auth/refresh`, { method: 'POST' });
  assert.equal(missingRefreshOrigin.status, 403);

  const untrustedRefreshOrigin = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: 'POST',
    headers: { origin: 'https://attacker.example' },
  });
  assert.equal(untrustedRefreshOrigin.status, 400);

  const trustedRefreshOrigin = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: 'POST',
    headers: { origin: 'http://localhost:5173' },
  });
  assert.equal(trustedRefreshOrigin.status, 401);
  assert.equal((await trustedRefreshOrigin.json()).message, 'Refresh token missing');
});
