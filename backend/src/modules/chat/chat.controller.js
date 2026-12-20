import * as service from './chat.service.js';
import { streamAnswer } from '../../integrations/ai/gemini.client.js';
import { sendSuccess } from '../../common/utils/api-response.js';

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

  let answer = '';
  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    if (prepared.sources.length) {
      for await (const token of streamAnswer(prepared.question, prepared.sources, prepared.history, abortController.signal)) {
        answer += token;
        send('token', { text: token });
      }
    } else {
      answer = service.NO_ANSWER;
      send('token', { text: answer });
    }
    if (!answer.trim()) throw new Error('Gemini stream returned no answer');
    const result = await service.persistAnswer(prepared, answer);
    send('done', {
      conversationId: result.conversation._id,
      message: result.assistantMessage,
      citations: result.assistantMessage.citations,
    });
  } catch (error) {
    if (!res.destroyed) {
      send('error', { message: 'Answer stream failed. Please retry.' });
      console.error('Chat stream failed:', error.name, error.statusCode || '');
    }
  } finally {
    if (!res.destroyed) res.end();
  }
};

export const listConversations = async (req, res) => sendSuccess(res, { data: { conversations: await service.listConversations(req.user.id) } });
export const listMessages = async (req, res) => sendSuccess(res, { data: { messages: await service.listMessages(req.user.id, req.params.id) } });
export const removeConversation = async (req, res) => {
  await service.deleteConversation(req.user.id, req.params.id);
  return sendSuccess(res, { message: 'Conversation deleted' });
};
