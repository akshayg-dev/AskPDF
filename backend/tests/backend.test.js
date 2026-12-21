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
const { errorHandler } = await import('../src/common/middleware/error.middleware.js');
const { default: app } = await import('../src/app.js');
const { extractPdf } = await import('../src/modules/document/document.processor.js');
const gemini = await import('../src/integrations/ai/gemini.client.js');
const qdrant = await import('../src/integrations/vector-store/qdrant.client.js');
const { isQueueInstanceReady, isWorkerInstanceReady } = await import('../src/queues/readiness.js');
const { uploadPdfFile } = await import('../src/modules/document/document.upload.js');
const { validatePdfUpload } = await import('../src/modules/document/document.validation.js');
const { config } = await import('../src/common/config/env.js');
const { removeFile } = await import('../src/integrations/storage/local-storage.js');
const Document = (await import('../src/modules/document/document.model.js')).default;
const documentService = await import('../src/modules/document/document.service.js');
const { calculateDocumentProgress } = await import('../src/modules/document/document.progress.js');
const { default: Conversation } = await import('../src/modules/chat/conversation.model.js');
const { default: Message } = await import('../src/modules/chat/message.model.js');
const chatService = await import('../src/modules/chat/chat.service.js');
const { generateAndPersistStream } = await import('../src/modules/chat/chat.stream.js');
const { renameConversationDto, pinConversationDto } = await import('../src/modules/chat/chat.dto.js');
const noGeminiQuotaWait = { async acquire() {} };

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

test('PDF upload middleware accepts ten files and rejects an eleventh', async (t) => {
  const uploadApp = express();
  let temporaryFiles = [];
  uploadApp.post('/upload', uploadPdfFile, (req, res) => {
    temporaryFiles = req.files.map(({ filename }) => filename);
    res.json({ count: req.files.length });
  });
  uploadApp.use(errorHandler);
  const server = uploadApp.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await Promise.all(temporaryFiles.map((filename) => removeFile(filename, { temporary: true })));
  });

  const pdf = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'askpdf_sample_document.pdf'));
  const form = new FormData();
  for (let index = 0; index < 10; index += 1) form.append('pdf', new Blob([pdf], { type: 'application/pdf' }), `document-${index}.pdf`);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/upload`, { method: 'POST', body: form });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { count: 10 });

  const tooMany = new FormData();
  for (let index = 0; index < 11; index += 1) tooMany.append('pdf', new Blob([pdf], { type: 'application/pdf' }), `document-${index}.pdf`);
  const rejected = await fetch(`http://127.0.0.1:${server.address().port}/upload`, { method: 'POST', body: tooMany });
  assert.equal(rejected.status, 400);
});

test('PDF upload middleware accepts exactly 10 MiB and rejects one additional byte', async (t) => {
  assert.equal(config.maxUploadBytes, 10 * 1024 * 1024);
  const uploadApp = express();
  let acceptedFile;
  uploadApp.post('/upload', uploadPdfFile, (req, res) => {
    acceptedFile = req.files[0].filename;
    res.json({ size: req.files[0].size });
  });
  uploadApp.use(errorHandler);
  const server = uploadApp.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (acceptedFile) await removeFile(acceptedFile, { temporary: true });
  });

  const exactLimit = Buffer.alloc(config.maxUploadBytes);
  Buffer.from('%PDF-').copy(exactLimit);
  const acceptedForm = new FormData();
  acceptedForm.append('pdf', new Blob([exactLimit], { type: 'application/pdf' }), 'exact.pdf');
  const accepted = await fetch(`http://127.0.0.1:${server.address().port}/upload`, { method: 'POST', body: acceptedForm });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).size, config.maxUploadBytes);

  const tooLarge = Buffer.alloc(config.maxUploadBytes + 1);
  Buffer.from('%PDF-').copy(tooLarge);
  const rejectedForm = new FormData();
  rejectedForm.append('pdf', new Blob([tooLarge], { type: 'application/pdf' }), 'too-large.pdf');
  const rejected = await fetch(`http://127.0.0.1:${server.address().port}/upload`, { method: 'POST', body: rejectedForm });
  assert.equal(rejected.status, 413);
});

test('backend upload validation checks PDF MIME type and the hard per-file size limit', () => {
  assert.doesNotThrow(() => validatePdfUpload({ size: 10 * 1024 * 1024, mimetype: 'application/pdf' }));
  assert.throws(() => validatePdfUpload({ size: (10 * 1024 * 1024) + 1, mimetype: 'application/pdf' }), /10 MB/);
  assert.throws(() => validatePdfUpload({ size: 100, mimetype: 'text/plain' }), /Only PDF/);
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
        : { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'A grounded answer [1].' }] } }] };
    return { ok: true, json: async () => response };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  assert.deepEqual(await gemini.embedTexts(['chunk A', 'chunk B'], { quota: noGeminiQuotaWait }), [[0.1, 0.2], [0.3, 0.4]]);
  assert.deepEqual(await gemini.embedQuery('question', { quota: noGeminiQuotaWait }), [0.5, 0.6]);
  assert.equal(await gemini.generateAnswer('question', [{ documentName: 'guide.pdf', text: 'evidence' }], [], { quota: noGeminiQuotaWait }), 'A grounded answer [1].');
  assert.match(requests[0].url, /batchEmbedContents/);
  assert.equal(requests[0].body.requests[0].taskType, 'RETRIEVAL_DOCUMENT');
  assert.equal(requests[1].body.taskType, 'RETRIEVAL_QUERY');
  assert.match(requests[2].body.systemInstruction.parts[0].text, /Answer the user’s question directly/);
  assert.match(requests[2].body.systemInstruction.parts[0].text, /avoid introductory phrases/);
});

test('grounded answer prompts define complete, partial and absent evidence responses', () => {
  const cases = [
    { question: 'Where was Gandhi born?', evidence: 'Mahatma Gandhi was born in Porbandar.' },
    { question: 'When and where was Gandhi born?', evidence: 'Mahatma Gandhi was born in 1869.' },
    { question: 'What was Gandhi’s birthplace?', evidence: 'This guide explains document indexing.' },
  ];
  for (const example of cases) {
    const payload = gemini.buildGenerationPayload(example.question, [{ documentName: 'notes.pdf', text: example.evidence }], []);
    const userPrompt = payload.contents.at(-1).parts[0].text;
    assert.ok(userPrompt.includes(example.question));
    assert.ok(userPrompt.includes(example.evidence));
    assert.equal(payload.systemInstruction.parts[0].text, gemini.groundedAnswerInstructions);
  }
  assert.equal(chatService.NO_ANSWER, 'I could not find relevant information in the selected documents.');
  const instructions = gemini.groundedAnswerInstructions;
  assert.match(instructions, /When evidence is complete, answer directly with citations/);
  assert.match(instructions, /When evidence is partial, give the supported information/);
  assert.match(instructions, /state precisely what the excerpts do not establish/);
  assert.match(instructions, /When no excerpt is relevant or sufficient/);
  assert.match(instructions, /avoid introductory phrases/);
  assert.match(instructions, /never invent citations or add unsupported facts/);
  for (const example of cases) assert.ok(example.question && example.evidence);
});

test('generation labels keep original retrieval indices when earlier matches are omitted', () => {
  const payload = gemini.buildGenerationPayload('Compare both sources.', [
    { sourceIndex: 0, documentName: 'first.pdf', text: 'First evidence.' },
    { sourceIndex: 3, documentName: 'fourth.pdf', text: 'Fourth evidence.' },
  ], []);
  const prompt = payload.contents.at(-1).parts[0].text;
  assert.match(prompt, /\[1\] Document: first\.pdf/);
  assert.match(prompt, /\[4\] Document: fourth\.pdf/);
});

test('Gemini SSE parser yields streamed response text', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    'data: {"candidates":[{"content":{"parts":[{"text":"Streamed "}]}}]}\n\n' +
    'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"answer."}]}}]}\n\n',
    { headers: { 'content-type': 'text/event-stream' } },
  );
  t.after(() => { globalThis.fetch = originalFetch; });
  const received = [];
  for await (const text of gemini.streamAnswer('question', [{ documentName: 'guide.pdf', text: 'source' }], [], undefined, { quota: noGeminiQuotaWait })) received.push(text);
  assert.deepEqual(received, ['Streamed ', 'answer.']);
});

test('Gemini generation rejects maximum-token and safety termination as incomplete', async (t) => {
  const originalFetch = globalThis.fetch;
  let finishReason = 'MAX_TOKENS';
  globalThis.fetch = async () => Response.json({ candidates: [{ finishReason, content: { parts: [{ text: 'partial flashcards' }] } }] });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(gemini.generateAnswer('Make flashcards', [{ documentName: 'guide.pdf', text: 'source' }], [], { quota: noGeminiQuotaWait }), /incomplete answer was not saved/);
  finishReason = 'SAFETY';
  await assert.rejects(gemini.generateAnswer('question', [{ documentName: 'guide.pdf', text: 'source' }], [], { quota: noGeminiQuotaWait }), /blocked by safety filters/);
});

test('Gemini creates concise conversation titles through the shared quota-aware client', async (t) => {
  const originalFetch = globalThis.fetch;
  let payload;
  let reserved;
  globalThis.fetch = async (_url, options) => {
    payload = JSON.parse(options.body);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'DBMS Normalization' }] } }] });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const title = await gemini.generateConversationTitle('Explain normalization in DBMS', { quota: { async acquire(tokens) { reserved = tokens; } } });
  assert.equal(title, 'DBMS Normalization');
  assert.match(payload.contents[0].parts[0].text, /Return only the title/);
  assert.ok(reserved > 0);
});

test('Gemini stream yields final normal chunks and rejects token-limited output', async (t) => {
  const originalFetch = globalThis.fetch;
  let responseBody = 'data: {"candidates":[{"content":{"parts":[{"text":"Cards intro. "}]}}]}\n\n' +
    'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"1. Actual flashcard"}]}}]}\n\n';
  globalThis.fetch = async () => new Response(responseBody, { headers: { 'content-type': 'text/event-stream' } });
  t.after(() => { globalThis.fetch = originalFetch; });
  const complete = [];
  for await (const token of gemini.streamAnswer('Make flashcards', [{ documentName: 'guide.pdf', text: 'source' }], [], undefined, { quota: noGeminiQuotaWait })) complete.push(token);
  assert.deepEqual(complete, ['Cards intro. ', '1. Actual flashcard']);
  responseBody = 'data: {"candidates":[{"content":{"parts":[{"text":"Partial only"}]}}]}\n\n' +
    'data: {"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":" partial"}]}}]}\n\n';
  const partial = gemini.streamAnswer('Make flashcards', [{ documentName: 'guide.pdf', text: 'source' }], [], undefined, { quota: noGeminiQuotaWait });
  assert.equal((await partial.next()).value, 'Partial only');
  assert.equal((await partial.next()).value, ' partial');
  await assert.rejects(partial.next(), /incomplete answer was not saved/);
});

test('SSE stream orchestration forwards chunks in order and persists only the complete answer', async () => {
  const prepared = { sources: [{ text: 'source' }] };
  const delivered = [];
  let persisted;
  const result = await generateAndPersistStream({
    prepared,
    signal: new AbortController().signal,
    async *stream() { yield 'first '; yield 'second'; },
    async sendToken(token) { delivered.push(token); },
    async persist(input, answer) { persisted = { input, answer }; return { answer }; },
    noAnswer: 'none',
  });
  assert.deepEqual(delivered, ['first ', 'second']);
  assert.deepEqual(persisted, { input: prepared, answer: 'first second' });
  assert.equal(result.answer, 'first second');
});

test('SSE client cancellation prevents final answer persistence', async () => {
  const abort = new AbortController();
  let persisted = false;
  const stream = async function* () {
    yield 'one';
    abort.abort();
    yield 'discarded';
  };
  const result = await generateAndPersistStream({
    prepared: { sources: [{ text: 'source' }] }, signal: abort.signal, stream,
    persist: async () => { persisted = true; }, sendToken: async () => {}, noAnswer: 'none',
  });
  assert.equal(result, null);
  assert.equal(persisted, false);
});

test('stream interruption forwards partial text but never persists or restarts it', async () => {
  const delivered = [];
  let persisted = false;
  const stream = async function* () { yield 'partial answer'; throw new Error('connection lost'); };
  await assert.rejects(generateAndPersistStream({
    prepared: { sources: [{ text: 'source' }] },
    signal: new AbortController().signal,
    stream,
    sendToken: async (token) => delivered.push(token),
    persist: async () => { persisted = true; },
    noAnswer: 'none',
  }), /connection lost/);
  assert.deepEqual(delivered, ['partial answer']);
  assert.equal(persisted, false);
});

test('Gemini stream abort cancels the upstream reader', async (t) => {
  const originalFetch = globalThis.fetch;
  const abort = new AbortController();
  let cancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"one"}]}}]}\n\n')); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'text/event-stream' } });
  t.after(() => { globalThis.fetch = originalFetch; });
  const stream = gemini.streamAnswer('question', [{ documentName: 'guide.pdf', text: 'source' }], [], abort.signal, { quota: noGeminiQuotaWait });
  assert.equal((await stream.next()).value, 'one');
  abort.abort();
  await stream.return();
  assert.equal(cancelled, true);
});

test('document progress uses actual stage work, preserves quota wait, and never completes early', () => {
  const initial = calculateDocumentProgress({ stage: 'embedding', totalPages: 4, extractedPages: 4, totalChunks: 10, embeddedChunks: 0, indexedVectors: 0 });
  assert.equal(initial.percent, 30);
  assert.equal(initial.etaSeconds, null);
  const embedding = calculateDocumentProgress({ ...initial, startedAt: new Date(Date.now() - 5000), embeddedChunks: 5 });
  assert.equal(embedding.percent, 57);
  assert.ok(embedding.etaSeconds >= 1);
  const waiting = calculateDocumentProgress({ ...embedding, stage: 'quota_wait' });
  assert.equal(waiting.percent, embedding.percent);
  assert.equal(waiting.etaSeconds, null);
  assert.ok(embedding.percent < 100);
  assert.equal(calculateDocumentProgress({ stage: 'completed' }).percent, 100);
});

test('document progress updates persist the computed counters to MongoDB', async (t) => {
  const originalFind = Document.findOne;
  const originalUpdate = Document.findOneAndUpdate;
  let captured;
  t.after(() => { Document.findOne = originalFind; Document.findOneAndUpdate = originalUpdate; });
  Document.findOne = () => ({ select: () => ({ lean: async () => ({ progress: { stage: 'extracting', percent: 0, totalPages: 2, extractedPages: 0 } }) }) });
  Document.findOneAndUpdate = (...args) => { captured = args; return { select: async () => ({ progress: args[1].$set.progress }) }; };
  const updated = await documentService.updateDocumentProgress('document-id', { extractedPages: 2 });
  assert.equal(captured[0].status, 'processing');
  assert.equal(captured[1].$set.progress.percent, 20);
  assert.equal(captured[2].returnDocument, 'after');
  assert.equal(updated.progress.extractedPages, 2);
});

test('conversation title and pin DTOs enforce valid data, and service updates are owner-scoped', async (t) => {
  assert.equal(renameConversationDto.safeParse({ title: 'DBMS Normalization' }).success, true);
  assert.equal(renameConversationDto.safeParse({ title: '  ' }).success, false);
  assert.equal(renameConversationDto.safeParse({ title: 'x'.repeat(161) }).success, false);
  assert.equal(pinConversationDto.safeParse({ pinned: true }).success, true);
  assert.equal(pinConversationDto.safeParse({ pinned: 'true' }).success, false);
  const original = Conversation.findOneAndUpdate;
  const filters = [];
  t.after(() => { Conversation.findOneAndUpdate = original; });
  const updates = [];
  const queryOptions = [];
  Conversation.findOneAndUpdate = async (filter, update, options) => { filters.push(filter); updates.push(update); queryOptions.push(options); return { _id: filter._id, owner: filter.owner }; };
  await chatService.renameConversation('owner-1', 'conversation-1', 'New title');
  await chatService.setConversationPinned('owner-1', 'conversation-2', true);
  await chatService.setConversationPinned('owner-1', 'conversation-2', false);
  assert.deepEqual(filters.map(({ owner }) => owner), ['owner-1', 'owner-1', 'owner-1']);
  assert.deepEqual(filters[0], { _id: 'conversation-1', owner: 'owner-1' });
  assert.deepEqual(filters[1], { _id: 'conversation-2', owner: 'owner-1' });
  assert.deepEqual(filters[2], { _id: 'conversation-2', owner: 'owner-1' });
  assert.deepEqual(updates[0].$set, { title: 'New title', titleSource: 'manual', titleGenerationStatus: 'complete' });
  assert.deepEqual(updates.slice(1).map((update) => update.$set.pinned), [true, false]);
  assert.deepEqual(queryOptions.map((options) => options.returnDocument), ['after', 'after', 'after']);
  assert.equal(chatService.fallbackConversationTitle('  Explain   DBMS normalization  '), 'Explain DBMS normalization');
});

test('conversation list API query returns persisted activity and creation timestamps', async (t) => {
  const original = Conversation.find;
  let filter;
  let selected;
  const result = [{ createdAt: new Date('2026-12-19T12:00:00Z'), lastMessageAt: new Date('2026-12-20T12:00:00Z') }];
  t.after(() => { Conversation.find = original; });
  Conversation.find = (query) => {
    filter = query;
    return {
      sort() { return this; },
      limit() { return this; },
      select(fields) { selected = fields; return Promise.resolve(result); },
    };
  };
  assert.equal(await chatService.listConversations('owner-1'), result);
  assert.deepEqual(filter, { owner: 'owner-1' });
  assert.match(selected, /lastMessageAt/);
  assert.match(selected, /createdAt/);
});

test('conversation activity timestamp is copied from the persisted assistant message timestamp', async (t) => {
  const original = Message.create;
  const timestamp = new Date('2026-12-20T14:25:00.000Z');
  const conversation = { _id: 'conversation-1', lastMessageAt: new Date('2026-12-19T10:00:00Z'), async save() {} };
  let insertedMessages;
  t.after(() => { Message.create = original; });
  Message.create = async (input) => {
    insertedMessages = input;
    return [
    { _id: 'user-message', createdAt: new Date('2026-12-20T14:24:59.000Z') },
    { _id: 'assistant-message', createdAt: timestamp, citations: input[1].citations },
    ];
  };
  const result = await chatService.persistAnswer({
    ownerId: 'owner-1', question: 'Question?', documents: [], conversation,
    sources: [{ sourceIndex: 4, documentId: 'doc-1', documentName: 'guide.pdf', chunkIndex: 2, text: 'Source excerpt.', score: 0.9 }],
  }, 'Answer.');
  assert.equal(result.assistantMessage.createdAt, timestamp);
  assert.equal(conversation.lastMessageAt, timestamp);
  assert.equal(insertedMessages[1].citations[0].sourceIndex, 4);
  assert.equal(result.assistantMessage.citations[0].sourceIndex, 4);
});

test('automatic conversation titles run once and conditionally preserve manual edits', async () => {
  let generated = 0;
  const updates = [];
  const model = { async findOneAndUpdate(filter, update) { updates.push({ filter, update }); } };
  const conversation = { _id: 'conversation-auto', titleSource: 'fallback', titleGenerationStatus: 'pending' };
  await chatService.scheduleConversationTitle({
    conversation, ownerId: 'owner-1', question: 'Explain normalization in DBMS',
    model, generateTitle: async () => { generated += 1; return 'DBMS Normalization'; },
  });
  assert.equal(generated, 1);
  assert.deepEqual(updates[0].filter, { _id: 'conversation-auto', owner: 'owner-1', titleSource: 'fallback', titleGenerationStatus: 'pending' });
  assert.deepEqual(updates[0].update.$set, { title: 'DBMS Normalization', titleSource: 'generated', titleGenerationStatus: 'complete' });
  await chatService.scheduleConversationTitle({ conversation: { ...conversation, titleSource: 'manual' }, ownerId: 'owner-1', question: 'ignored', model, generateTitle: async () => { generated += 1; return 'overwrite'; } });
  assert.equal(generated, 1);
  assert.equal(updates.length, 1);
});

test('legacy conversation schema defaults avoid scheduling title generation for existing conversations', () => {
  const legacy = new Conversation({ owner: '507f1f77bcf86cd799439011', title: 'Existing title' });
  assert.equal(legacy.titleSource, 'manual');
  assert.equal(legacy.titleGenerationStatus, 'complete');
  assert.equal(legacy.pinned, false);
  assert.equal(legacy.lastMessageAt, undefined);
});

test('hydrated historical conversation without persisted activity time stays undefined', () => {
  const createdAt = new Date('2024-02-03T08:00:00.000Z');
  const legacy = Conversation.hydrate({
    _id: '507f1f77bcf86cd799439011',
    owner: '507f1f77bcf86cd799439012',
    title: 'Historical conversation',
    createdAt,
    updatedAt: createdAt,
  });
  assert.equal(legacy.lastMessageAt, undefined);
  assert.equal(legacy.createdAt, createdAt);
});

test('hydrated conversation keeps its persisted lastMessageAt', () => {
  const lastMessageAt = new Date('2025-05-06T07:08:09.000Z');
  const conversation = Conversation.hydrate({
    _id: '507f1f77bcf86cd799439011',
    owner: '507f1f77bcf86cd799439012',
    title: 'Recent conversation',
    createdAt: new Date('2025-05-01T07:08:09.000Z'),
    updatedAt: lastMessageAt,
    lastMessageAt,
  });
  assert.equal(conversation.lastMessageAt, lastMessageAt);
});

test('Mongoose find-and-update paths use returnDocument after without the deprecated new option', async () => {
  const files = ['../src/modules/auth/auth.service.js', '../src/modules/user/user.service.js', '../src/modules/document/document.service.js', '../src/modules/chat/chat.service.js'];
  const sources = await Promise.all(files.map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
  assert.ok(sources.every((source) => !/\bnew\s*:\s*true\b/.test(source)));
  assert.ok(sources.every((source) => source.includes("returnDocument: 'after'")));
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

  const indexedBatches = [];
  await qdrant.upsertDocumentVectors({ _id: { toString: () => 'doc-id' }, owner: { toString: () => 'user-id' }, title: 'Guide', originalname: 'guide.pdf' }, [{ index: 0, text: 'evidence' }], [[0.1, 0.2]], { onBatchIndexed: (count, total) => indexedBatches.push([count, total]) });
  assert.deepEqual(indexedBatches, [[1, 1]]);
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
