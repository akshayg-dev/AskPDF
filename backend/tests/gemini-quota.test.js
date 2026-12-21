import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiQuotaLimiter, createRedisGeminiQuotaReserver, reserveGeminiQuotaScript } from '../src/integrations/ai/gemini.quota.js';
import { embedTexts, estimateGeminiTokenUpperBound, fetchGemini, generateAnswer, streamAnswer } from '../src/integrations/ai/gemini.client.js';
import { createDocumentJobProcessor } from '../src/queues/document.worker.js';
import { config } from '../src/common/config/env.js';

class AtomicQuotaRedisFake {
  constructor() {
    this.now = 10_000;
    this.windows = new Map();
    this.costs = new Map();
  }

  async eval(script, keyCount, ...args) {
    assert.equal(script, reserveGeminiQuotaScript);
    const keys = args.slice(0, keyCount);
    const [id, rpmLimit, tpmLimit, rpdLimit, tokenCost] = args.slice(keyCount);
    const [rpmKey, tpmKey, costKey, rpdKey] = keys;
    const window = (key, duration) => {
      if (!this.windows.has(key)) this.windows.set(key, new Map());
      const events = this.windows.get(key);
      for (const [eventId, timestamp] of events) if (timestamp <= this.now - duration) events.delete(eventId);
      return events;
    };

    const rpm = window(rpmKey, 60_000);
    const tpm = window(tpmKey, 60_000);
    const daily = window(rpdKey, 86_400_000);
    const costs = this.costs.get(costKey) || new Map();
    this.costs.set(costKey, costs);
    let waitMs = 0;
    const oldestExpiry = (events, duration) => Math.min(...events.values()) + duration - this.now + 1;
    if (rpm.size >= rpmLimit) waitMs = Math.max(waitMs, oldestExpiry(rpm, 60_000));

    let usedTokens = [...tpm.keys()].reduce((sum, eventId) => sum + (costs.get(eventId) || 0), 0);
    if (usedTokens + tokenCost > tpmLimit) {
      for (const [eventId] of [...tpm.entries()].sort((left, right) => left[1] - right[1])) {
        usedTokens -= costs.get(eventId) || 0;
        if (usedTokens + tokenCost <= tpmLimit) {
          waitMs = Math.max(waitMs, tpm.get(eventId) + 60_000 - this.now + 1);
          break;
        }
      }
    }
    if (daily.size >= rpdLimit) waitMs = Math.max(waitMs, oldestExpiry(daily, 86_400_000));
    if (waitMs > 0) return [0, waitMs];

    rpm.set(id, this.now);
    tpm.set(id, this.now);
    costs.set(id, tokenCost);
    daily.set(id, this.now);
    return [1, 0];
  }
}

let reservationSequence = 0;
const makeReserver = (redis, limits, prefix = 'test') => {
  let id = 0;
  const instance = ++reservationSequence;
  return createRedisGeminiQuotaReserver({ redis, limits, keyPrefix: prefix, createId: () => `i${instance}-r${++id}` });
};

test('shared Gemini RPM window throttles requests and releases capacity after a minute', async () => {
  const redis = new AtomicQuotaRedisFake();
  const reserve = makeReserver(redis, { rpm: 2, tpm: 100, rpd: 100 });
  assert.equal(await reserve(10), 0);
  assert.equal(await reserve(10), 0);
  assert.equal(await reserve(10), 60_001);
  redis.now += 60_001;
  assert.equal(await reserve(10), 0);
});

test('shared Gemini TPM window accounts for token cost rather than request count', async () => {
  const redis = new AtomicQuotaRedisFake();
  const reserve = makeReserver(redis, { rpm: 100, tpm: 10, rpd: 100 });
  assert.equal(await reserve(7), 0);
  assert.equal(await reserve(4), 60_001);
  redis.now += 60_001;
  assert.equal(await reserve(4), 0);
});

test('daily request cap is shared and uses a conservative rolling 24-hour window', async () => {
  const redis = new AtomicQuotaRedisFake();
  const reserve = makeReserver(redis, { rpm: 100, tpm: 100, rpd: 2 });
  assert.equal(await reserve(1), 0);
  assert.equal(await reserve(1), 0);
  assert.equal(await reserve(1), 86_400_001);
  redis.now += 86_400_001;
  assert.equal(await reserve(1), 0);
});

test('two independent worker limiters share one atomic Redis budget under concurrency', async () => {
  const redis = new AtomicQuotaRedisFake();
  const first = makeReserver(redis, { rpm: 5, tpm: 100, rpd: 100 }, 'shared');
  const second = makeReserver(redis, { rpm: 5, tpm: 100, rpd: 100 }, 'shared');
  const reservations = await Promise.all(Array.from({ length: 20 }, (_item, index) => (index % 2 ? first : second)(10)));
  assert.equal(reservations.filter((waitMs) => waitMs === 0).length, 5);
  assert.equal(reservations.filter((waitMs) => waitMs > 0).length, 15);
});

test('quota limiter waits for the atomic reservation window instead of sending early', async () => {
  const waits = [];
  const stages = [];
  const reservations = [2500, 0];
  const limiter = createGeminiQuotaLimiter({
    reserve: async () => reservations.shift(),
    sleep: async (milliseconds) => waits.push(milliseconds),
    random: () => 0,
    maxTokens: 100,
  });
  await limiter.acquire(80, undefined, (milliseconds) => stages.push(milliseconds));
  assert.deepEqual(waits, [2500]);
  assert.deepEqual(stages, [2500]);
});

test('daily quota exhaustion is deferred instead of holding a worker or HTTP request for hours', async () => {
  const limiter = createGeminiQuotaLimiter({
    reserve: async () => 86_400_001,
    sleep: async () => assert.fail('Long daily quota waits must be deferred'),
    maxTokens: 100,
  });
  await assert.rejects(limiter.acquire(1), (error) => error.retryable && error.retryAfterMs === 86_400_001);
});

test('an aborted chat request exits quota waiting without another Gemini reservation', async () => {
  const abort = new AbortController();
  let reservations = 0;
  const limiter = createGeminiQuotaLimiter({
    reserve: async () => { reservations += 1; return 50_000; },
    sleep: (_milliseconds, signal) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason || new DOMException('Aborted', 'AbortError')), { once: true });
    }),
    maxTokens: 100,
  });
  const waiting = limiter.acquire(10, abort.signal);
  await new Promise((resolve) => setImmediate(resolve));
  abort.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(reservations, 1);
});

test('Gemini retries transient errors with Retry-After and charges each request reservation', async () => {
  const originalFetch = globalThis.fetch;
  const reservations = [];
  const waits = [];
  globalThis.fetch = async (_url, options) => {
    const calls = globalThis.fetch.calls = (globalThis.fetch.calls || 0) + 1;
    assert.ok(options.signal);
    return calls === 1
      ? new Response(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED' } }), { status: 429, headers: { 'retry-after': '2' } })
      : Response.json({ embedding: { values: [0.1, 0.2] } });
  };
  try {
    const response = await fetchGemini('gemini-embedding-001', 'embedContent', { content: { parts: [{ text: 'question' }] } }, {
      quota: { async acquire(tokens) { reservations.push(tokens); } },
      sleep: async (milliseconds) => waits.push(milliseconds),
      random: () => 0,
    });
    assert.equal(response.status, 200);
    assert.equal(globalThis.fetch.calls, 2);
    assert.equal(reservations.length, 2);
    assert.ok(waits[0] >= 2000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini batches embeddings to a conservative request token budget', async () => {
  const originalFetch = globalThis.fetch;
  const quotaCosts = [];
  const batchSizes = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    batchSizes.push(body.requests.length);
    return Response.json({ embeddings: body.requests.map((_request, index) => ({ values: [index / 10] })) });
  };
  try {
    const vectors = await embedTexts(Array.from({ length: 20 }, () => 'a'.repeat(1000)), {
      quota: { async acquire(tokens) { quotaCosts.push(tokens); } },
    });
    assert.equal(vectors.length, 20);
    assert.equal(batchSizes.length, 2);
    assert.ok(batchSizes.every((size) => size <= 32));
    assert.ok(quotaCosts.every((cost) => cost <= config.geminiMaxTpm));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generation trims oldest history and source excerpts to stay within the shared TPM budget', async () => {
  const originalFetch = globalThis.fetch;
  let requestPayload;
  let reservedTokens;
  globalThis.fetch = async (_url, options) => {
    requestPayload = JSON.parse(options.body);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Grounded answer.' }] } }] });
  };
  try {
    const answer = await generateAnswer(
      'q'.repeat(8000),
      Array.from({ length: 8 }, (_item, index) => ({ documentName: `source-${index}.pdf`, text: 'e'.repeat(2200) })),
      Array.from({ length: 8 }, (_item, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `${index}` + 'h'.repeat(1500) })),
      { quota: { async acquire(tokens) { reservedTokens = tokens; } } },
    );
    assert.equal(answer, 'Grounded answer.');
    assert.ok(reservedTokens <= config.geminiMaxTpm);
    assert.ok(estimateGeminiTokenUpperBound(requestPayload) <= config.geminiMaxTpm);
    assert.ok(requestPayload.contents.length < 9);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('transient 5xx retries use increasing exponential delays', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const waits = [];
  globalThis.fetch = async () => {
    calls += 1;
    return calls <= 3 ? new Response('{}', { status: 503 }) : Response.json({ ok: true });
  };
  try {
    await fetchGemini('gemini-2.5-flash', 'generateContent', { contents: [{ parts: [{ text: 'hello' }] }] }, {
      quota: { async acquire() {} },
      sleep: async (milliseconds) => waits.push(milliseconds),
      random: () => 0,
    });
    assert.equal(calls, 4);
    assert.deepEqual(waits, [500, 1000, 2000]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini 503 retry exhaustion is bounded and preserves provider diagnostics', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const waits = [];
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'temporary model capacity issue' } }), { status: 503 });
  };
  try {
    await assert.rejects(fetchGemini('gemini-2.5-flash', 'generateContent', { contents: [{ parts: [{ text: 'hello' }] }] }, {
      quota: { async acquire() {} }, sleep: async (milliseconds) => waits.push(milliseconds), random: () => 0,
    }), (error) => {
      assert.equal(error.origin, 'gemini');
      assert.equal(error.providerStatus, 503);
      assert.equal(error.providerCode, 'UNAVAILABLE');
      assert.equal(error.providerMessage, 'temporary model capacity issue');
      assert.equal(error.attempt, 4);
      assert.equal(error.maxAttempts, 4);
      assert.equal(error.retriesExhausted, true);
      assert.equal(error.retryDelayMs, 2000);
      return true;
    });
    assert.equal(calls, 4);
    assert.deepEqual(waits, [500, 1000, 2000]);
  } finally { globalThis.fetch = originalFetch; }
});

test('a Gemini 503 with no provider code is retried and logged with attempt metadata', async () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  let calls = 0;
  const warnings = [];
  globalThis.fetch = async () => {
    calls += 1;
    return calls === 1
      ? new Response(JSON.stringify({ error: { message: 'temporary backend unavailable' } }), { status: 503 })
      : Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Complete.' }] } }] });
  };
  console.warn = (...args) => warnings.push(args);
  try {
    const answer = await generateAnswer('question', [{ documentName: 'guide.pdf', text: 'evidence' }], [], {
      quota: { async acquire() {} }, sleep: async () => {}, random: () => 0,
    });
    assert.equal(answer, 'Complete.');
    assert.equal(calls, 2);
    assert.equal(warnings.length, 1);
    assert.deepEqual(warnings[0][1], {
      origin: 'gemini', model: 'gemini-2.5-flash', status: 503,
      providerCode: null, providerMessage: 'temporary backend unavailable', providerRetryAfter: null,
      retryAfterMs: 0, attempt: 1, maxAttempts: 4, retryDelayMs: 500,
      retriesExhausted: false, retryDeferred: false, streamStarted: false,
    });
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});

test('a provider stream failure after its first token is not restarted or charged twice', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let reservations = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"first token"}]}}]}\n\n'));
      },
      pull(controller) { controller.error(new Error('provider stream reset')); },
    }), { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const stream = streamAnswer('question', [{ documentName: 'guide.pdf', text: 'evidence' }], [], undefined, {
      quota: { async acquire() { reservations += 1; } },
    });
    assert.equal((await stream.next()).value, 'first token');
    await assert.rejects(stream.next(), (error) => {
      assert.equal(error.providerCode, 'STREAM_INTERRUPTED');
      assert.equal(error.streamStarted, true);
      assert.equal(error.attempt, 1);
      assert.equal(error.maxAttempts, 4);
      assert.equal(error.retriesExhausted, false);
      return true;
    });
    assert.equal(calls, 1);
    assert.equal(reservations, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('long Gemini Retry-After values are propagated without sleeping in the request handler', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 429, headers: { 'retry-after': '3600' } });
  try {
    await assert.rejects(fetchGemini('gemini-embedding-001', 'embedContent', { content: { parts: [{ text: 'text' }] } }, {
      quota: { async acquire() {} },
      sleep: async () => assert.fail('Long retry delays must be returned to the caller'),
    }), (error) => error.retryable && error.origin === 'gemini' && error.providerStatus === 429 && error.retryAfterMs === 3_600_000 && !error.retriesExhausted && error.retryDeferred);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('permanent Gemini errors are not retried', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: 'invalid key' } }), { status: 403 });
  };
  try {
    await assert.rejects(fetchGemini('gemini-embedding-001', 'embedContent', { content: { parts: [{ text: 'question' }] } }, {
      quota: { async acquire() {} },
      sleep: async () => assert.fail('Permanent errors must not back off and retry'),
    }), { permanent: true });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('temporary Gemini quota errors rate-limit the persistent BullMQ job without failing it', async () => {
  const rateLimits = [];
  const rateLimitedMarker = new Error('BullMQ rate-limited marker');
  const processor = createDocumentJobProcessor({
    processDocument: async () => { throw { retryable: true, retryAfterMs: 12_000, message: 'temporary quota' }; },
    rateLimit: async (duration) => rateLimits.push(duration),
    rateLimitError: () => rateLimitedMarker,
    random: () => 0,
  });
  await assert.rejects(processor({ data: { documentId: 'doc-1' }, attemptsStarted: 4 }), (error) => error === rateLimitedMarker);
  assert.equal(rateLimits.length, 1);
  assert.ok(rateLimits[0] >= 12_000);
});

test('permanent Gemini errors bypass BullMQ retry scheduling', async () => {
  const processor = createDocumentJobProcessor({
    processDocument: async () => { throw { permanent: true, message: 'invalid API key' }; },
    rateLimit: async () => assert.fail('Permanent failures must not rate-limit the queue'),
  });
  await assert.rejects(processor({ data: { documentId: 'doc-2' }, attemptsStarted: 1 }), /invalid API key/);
});
