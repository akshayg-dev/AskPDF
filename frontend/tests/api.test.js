import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, apiRequest, authApi, conversationsApi, documentsApi, getAccessToken, refreshSession, setAccessToken, streamChat, uploadDocuments } from '../src/services/api.js';

test('refresh uses credentialed cookie auth and stores the rotated access token', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(null); });
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return Response.json({ success: true, data: { accessToken: 'refreshed-access-token' } });
  };

  assert.equal(await refreshSession(), 'refreshed-access-token');
  assert.equal(getAccessToken(), 'refreshed-access-token');
  assert.equal(captured.url, 'http://localhost:3000/api/auth/refresh');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.credentials, 'include');
  assert.equal(captured.options.headers.Authorization, undefined);
});

test('protected API requests send a bearer token and retry once after cookie refresh', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(null); });
  setAccessToken('expired-access-token');
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (requests.length === 1) return Response.json({ success: false, message: 'Expired' }, { status: 401 });
    if (String(url).endsWith('/api/auth/refresh')) return Response.json({ success: true, data: { accessToken: 'fresh-access-token' } });
    return Response.json({ success: true, data: { user: { name: 'Riley' } } });
  };

  const response = await apiRequest('/api/auth/me');
  assert.equal(response.data.user.name, 'Riley');
  assert.equal(requests.length, 3);
  assert.equal(requests[0].options.headers.get('Authorization'), 'Bearer expired-access-token');
  assert.equal(requests[1].options.credentials, 'include');
  assert.equal(requests[2].options.headers.get('Authorization'), 'Bearer fresh-access-token');
});

test('login sends the backend credential fields and installs its access token', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(null); });
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return Response.json({ success: true, data: { accessToken: 'login-access-token', user: { id: 'u1', name: 'Riley' } } });
  };

  const user = await authApi.login({ email: 'riley@example.com', password: 'secure-password1' });
  assert.equal(user.name, 'Riley');
  assert.equal(getAccessToken(), 'login-access-token');
  assert.equal(request.url, 'http://localhost:3000/api/auth/login');
  assert.deepEqual(JSON.parse(request.options.body), { email: 'riley@example.com', password: 'secure-password1' });
  assert.equal(request.options.credentials, 'include');
});

test('logout uses the existing authenticated endpoint', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(originalToken); });
  setAccessToken('logout-token');
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return Response.json({ success: true, message: 'Logged out' });
  };

  await authApi.logout();
  assert.equal(request.url, 'http://localhost:3000/api/auth/logout');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.get('Authorization'), 'Bearer logout-token');
});

test('document and conversation methods use the existing backend routes', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalToken = getAccessToken();
  const urls = [];
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(originalToken); });
  setAccessToken('route-access-token');
  globalThis.fetch = async (url, options) => {
    urls.push({ url: String(url), method: options.method || 'GET' });
    return Response.json({ success: true, data: {} });
  };

  await documentsApi.list(2, 20);
  await documentsApi.rename('507f1f77bcf86cd799439011', 'New title');
  await documentsApi.reprocess('507f1f77bcf86cd799439011');
  await conversationsApi.list();
  await conversationsApi.messages('507f1f77bcf86cd799439012');
  await conversationsApi.rename('507f1f77bcf86cd799439012', 'Renamed');
  await conversationsApi.setPinned('507f1f77bcf86cd799439012', true);
  assert.deepEqual(urls, [
    { url: 'http://localhost:3000/api/documents?page=2&limit=20', method: 'GET' },
    { url: 'http://localhost:3000/api/documents/507f1f77bcf86cd799439011', method: 'PATCH' },
    { url: 'http://localhost:3000/api/documents/507f1f77bcf86cd799439011/reprocess', method: 'POST' },
    { url: 'http://localhost:3000/api/chat/conversations', method: 'GET' },
    { url: 'http://localhost:3000/api/chat/conversations/507f1f77bcf86cd799439012/messages', method: 'GET' },
    { url: 'http://localhost:3000/api/chat/conversations/507f1f77bcf86cd799439012/title', method: 'PATCH' },
    { url: 'http://localhost:3000/api/chat/conversations/507f1f77bcf86cd799439012/pin', method: 'PATCH' },
  ]);
});

test('multi-PDF upload uses the pdf multipart field and reports byte progress', async (t) => {
  const originalXhr = globalThis.XMLHttpRequest;
  const originalToken = getAccessToken();
  const progress = [];
  let capturedBody;
  let capturedHeaders;
  let capturedUrl;
  class FakeXhr {
    upload = {};
    open(method, url) { this.method = method; this.url = url; capturedUrl = url; }
    setRequestHeader(name, value) { capturedHeaders = { ...capturedHeaders, [name]: value }; }
    send(body) {
      capturedBody = body;
      this.status = 201;
      this.responseText = JSON.stringify({ success: true, data: { documents: [{ _id: 'a' }, { _id: 'b' }], failures: [] } });
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      this.onload();
    }
  }
  globalThis.XMLHttpRequest = FakeXhr;
  t.after(() => { globalThis.XMLHttpRequest = originalXhr; setAccessToken(originalToken); });
  setAccessToken('upload-token');

  const files = [new File(['%PDF-one'], 'one.pdf', { type: 'application/pdf' }), new File(['%PDF-two'], 'two.pdf', { type: 'application/pdf' })];
  const response = await uploadDocuments(files, (value) => progress.push(value));
  assert.equal(response.data.documents.length, 2);
  assert.equal(capturedUrl, 'http://localhost:3000/api/documents');
  assert.equal(capturedBody.getAll('pdf').length, 2);
  assert.equal(capturedHeaders.Authorization, 'Bearer upload-token');
  assert.deepEqual(progress, [50, 100]);
});

test('all-failed upload preserves backend per-file failure details on HTTP 400', async (t) => {
  const originalXhr = globalThis.XMLHttpRequest;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.XMLHttpRequest = originalXhr; setAccessToken(originalToken); });
  class FakeXhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    send() {
      this.status = 400;
      this.responseText = JSON.stringify({
        success: true,
        message: 'No PDF files were accepted',
        data: { documents: [], failures: [{ filename: 'broken.pdf', status: 400, message: 'Uploaded file is not a valid PDF' }] },
      });
      this.onload();
    }
  }
  globalThis.XMLHttpRequest = FakeXhr;
  await assert.rejects(uploadDocuments([new File(['invalid'], 'broken.pdf', { type: 'application/pdf' })]), (error) => {
    assert.equal(error.message, 'No PDF files were accepted');
    assert.deepEqual(error.details.uploadFailures, [{ filename: 'broken.pdf', status: 400, message: 'Uploaded file is not a valid PDF' }]);
    return true;
  });
});

test('partial-success upload still resolves accepted documents and individual failures', async (t) => {
  const originalXhr = globalThis.XMLHttpRequest;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.XMLHttpRequest = originalXhr; setAccessToken(originalToken); });
  class FakeXhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    send() {
      this.status = 207;
      this.responseText = JSON.stringify({
        success: true,
        data: { documents: [{ _id: 'accepted-1' }], failures: [{ filename: 'bad.pdf', status: 400, message: 'Not a valid PDF' }] },
      });
      this.onload();
    }
  }
  globalThis.XMLHttpRequest = FakeXhr;
  const response = await uploadDocuments([new File(['%PDF'], 'good.pdf', { type: 'application/pdf' })]);
  assert.deepEqual(response.data.documents.map(({ _id }) => _id), ['accepted-1']);
  assert.equal(response.data.failures[0].filename, 'bad.pdf');
});

test('chat streaming parses token and done events across split network chunks', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(originalToken); });
  setAccessToken('chat-token');
  const encoder = new TextEncoder();
  const chunks = [
    'event: token\ndata: {"text":"A cited "}\n\n',
    'event: token\ndata: {"text":"answer."}\n\n',
    'event: done\ndata: {"conversationId":"conversation-1","userMessage":{"_id":"user-1","content":"What matters?"},"message":{"content":"A cited answer.","citations":[{"documentName":"guide.pdf","chunkIndex":0,"excerpt":"A source."}]}}\n\n',
  ];
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'http://localhost:3000/api/chat/stream');
    assert.equal(options.credentials, 'include');
    assert.equal(options.headers.get('Authorization'), 'Bearer chat-token');
    assert.deepEqual(JSON.parse(options.body), { question: 'What matters?' });
    return new Response(new ReadableStream({
      start(controller) {
        const combined = chunks.join('');
        controller.enqueue(encoder.encode(combined.slice(0, 37)));
        controller.enqueue(encoder.encode(combined.slice(37, 91)));
        controller.enqueue(encoder.encode(combined.slice(91)));
        controller.close();
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } });
  };

  const tokens = [];
  const result = await streamChat({ question: 'What matters?' }, { onToken: (token) => tokens.push(token) });
  assert.deepEqual(tokens, ['A cited ', 'answer.']);
  assert.equal(result.conversationId, 'conversation-1');
  assert.equal(result.userMessage._id, 'user-1');
  assert.equal(result.message.citations[0].documentName, 'guide.pdf');
});

test('chat stream errors preserve Gemini retry-after timing for the caller', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(originalToken); });
  setAccessToken('chat-token');
  globalThis.fetch = async () => new Response('event: error\ndata: {"message":"Answer stream failed. Please retry.","retryAfterMs":3600000}\n\n', {
    headers: { 'Content-Type': 'text/event-stream' },
  });
  await assert.rejects(streamChat({ question: 'What matters?' }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 503);
    assert.equal(error.details.retryAfterMs, 3_600_000);
    return true;
  });
});

test('stream reports incomplete Gemini output as a non-retryable bad gateway response', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalToken = getAccessToken();
  t.after(() => { globalThis.fetch = originalFetch; setAccessToken(originalToken); });
  setAccessToken('chat-token');
  globalThis.fetch = async () => new Response('event: error\ndata: {"message":"Gemini reached its response length limit.","status":502,"code":"GEMINI_INCOMPLETE_RESPONSE","retryable":false}\n\n', {
    headers: { 'Content-Type': 'text/event-stream' },
  });
  await assert.rejects(streamChat({ question: 'Make flashcards' }), (error) => {
    assert.equal(error.status, 502);
    assert.match(error.message, /response length limit/);
    return true;
  });
});
