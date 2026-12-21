import * as service from './chat.service.js';
import { streamAnswer } from '../../integrations/ai/gemini.client.js';
import { sendSuccess } from '../../common/utils/api-response.js';
import { generateAndPersistStream } from './chat.stream.js';

const writeEvent = async (res, event, data) => {
  if (res.destroyed || res.writableEnded) return false;
  const writable = res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (!writable) await new Promise((resolve) => {
    res.once('drain', resolve);
    res.once('close', resolve);
  });
  return !res.destroyed && !res.writableEnded;
};

export const ask = async (req, res) => {
  const result = await service.ask(req.user.id, req.body);
  return sendSuccess(res, {
    message: 'Answer generated',
    data: {
      conversationId: result.conversation._id,
      userMessage: result.userMessage,
      answer: result.assistantMessage,
    },
  });
};

export const stream = async (req, res) => {
  const prepared = await service.prepareAnswer(req.user.id, req.body);
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });
  const heartbeat = setInterval(() => {
    if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n');
  }, 15_000);
  heartbeat.unref?.();
  let streamStarted = false;

  try {
    const result = await generateAndPersistStream({
      prepared,
      signal: abortController.signal,
      stream: (input, signal) => streamAnswer(input.question, input.sources, input.history, signal),
      persist: service.persistAnswer,
      sendToken: async (text) => {
        if (!(await writeEvent(res, 'token', { text }))) throw new DOMException('Client disconnected', 'AbortError');
        streamStarted = true;
      },
      noAnswer: service.NO_ANSWER,
    });
    if (!result) return;
    await writeEvent(res, 'done', {
      conversationId: result.conversation._id,
      userMessage: result.userMessage,
      message: result.assistantMessage,
      citations: result.assistantMessage.citations,
    });
  } catch (error) {
    if (!res.destroyed && !abortController.signal.aborted) {
      const retryDelay = error.retryAfterMs > 0 ? ` Please retry in about ${Math.ceil(error.retryAfterMs / 1000)} seconds.` : '';
      const errorMessage = error.code === 'GEMINI_INCOMPLETE_RESPONSE' || error.permanent
        ? error.message
        : error.providerStatus === 429
          ? `Gemini is temporarily rate-limited. The partial answer was not saved.${retryDelay}`
          : error.retriesExhausted
            ? `Gemini could not finish this response after retrying temporary failures. The partial answer was not saved.${retryDelay}`
            : `Gemini could not finish this response. The partial answer was not saved.${retryDelay}`;
      await writeEvent(res, 'error', {
        message: errorMessage,
        status: error.statusCode || 503,
        ...(error.code ? { code: error.code } : {}),
        retryable: Boolean(error.retryable),
        ...(error.retryable && error.retryAfterMs > 0 ? { retryAfterMs: error.retryAfterMs } : {}),
      });
      console.error('Chat stream failed', {
        kind: error.name,
        code: error.code || 'CHAT_STREAM_FAILURE',
        origin: error.origin || (error.providerStatus ? 'gemini' : 'application'),
        status: error.providerStatus ?? error.statusCode ?? null,
        providerCode: error.providerCode || null,
        providerMessage: error.providerMessage || null,
        providerRetryAfter: error.providerRetryAfter ?? null,
        retryAfterMs: error.retryAfterMs || 0,
        attempt: error.attempt ?? null,
        maxAttempts: error.maxAttempts ?? null,
        retryDelayMs: error.retryDelayMs ?? null,
        retriesExhausted: Boolean(error.retriesExhausted),
        retryDeferred: Boolean(error.retryDeferred),
        streamStarted: Boolean(streamStarted || error.streamStarted),
      });
    }
  } finally {
    clearInterval(heartbeat);
    if (!res.destroyed) res.end();
  }
};

export const listConversations = async (req, res) => sendSuccess(res, { data: { conversations: await service.listConversations(req.user.id) } });
export const listMessages = async (req, res) => sendSuccess(res, { data: { messages: await service.listMessages(req.user.id, req.params.id) } });
export const removeConversation = async (req, res) => {
  await service.deleteConversation(req.user.id, req.params.id);
  return sendSuccess(res, { message: 'Conversation deleted' });
};
export const renameConversation = async (req, res) => sendSuccess(res, {
  message: 'Conversation renamed',
  data: { conversation: await service.renameConversation(req.user.id, req.params.id, req.body.title) },
});
export const pinConversation = async (req, res) => sendSuccess(res, {
  message: req.body.pinned ? 'Conversation pinned' : 'Conversation unpinned',
  data: { conversation: await service.setConversationPinned(req.user.id, req.params.id, req.body.pinned) },
});
