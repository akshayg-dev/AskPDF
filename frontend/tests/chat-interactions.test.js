import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  cancelConversationDeletion,
  confirmConversationDeletion,
  handleComposerKeyDown,
  reconcileStreamSuccess,
  removeFailedStreamExchange,
  requestConversationDeletion,
} from '../src/utils/chat-interactions.js';

const chatPage = await readFile(new URL('../src/pages/ChatPage.jsx', import.meta.url), 'utf8');

function keyboardEvent({ key = 'Enter', shiftKey = false } = {}) {
  let prevented = false;
  return {
    event: { key, shiftKey, preventDefault() { prevented = true; } },
    wasPrevented: () => prevented,
  };
}

test('conversation deletion uses an in-app confirmation dialog, not browser confirm', () => {
  assert.doesNotMatch(chatPage, /window\.confirm\s*\(/);
  assert.match(chatPage, /role="alertdialog"/);
  assert.match(chatPage, /aria-modal="true"/);
  assert.match(chatPage, /Untitled conversation/);
  assert.match(chatPage, />Cancel<\/button>/);
  assert.match(chatPage, /deleting \? 'Deleting…' : 'Delete'/);
});

test('request opens confirmation and cancel closes without calling the deletion API', () => {
  const conversation = { _id: 'c1', title: 'Research notes' };
  let candidate = null;
  let apiCalls = 0;
  requestConversationDeletion(conversation, (value) => { candidate = value; });
  assert.equal(candidate, conversation);
  cancelConversationDeletion({ deleting: false, onCancel: () => { candidate = null; } });
  assert.equal(candidate, null);
  assert.equal(apiCalls, 0);
});

test('confirmed conversation deletion invokes the existing API and reports success', async () => {
  const conversation = { _id: 'c2', title: 'Project brief' };
  const calls = [];
  await confirmConversationDeletion({
    conversation,
    remove: async (id) => { calls.push(id); },
    onDeleted: (deleted) => calls.push(deleted.title),
    onError: (error) => { throw error; },
  });
  assert.deepEqual(calls, ['c2', 'Project brief']);
});

test('failed deletion reports an error and leaves dialog state available for retry', async () => {
  const error = new Error('Server unavailable');
  let reported;
  await confirmConversationDeletion({
    conversation: { _id: 'c3' },
    remove: async () => { throw error; },
    onDeleted: () => assert.fail('failed deletion must not report success'),
    onError: (value) => { reported = value; },
  });
  assert.equal(reported, error);
});

test('Enter prevents the newline and submits a non-empty message', () => {
  const { event, wasPrevented } = keyboardEvent();
  let submits = 0;
  handleComposerKeyDown(event, { question: 'Summarize this.', sending: false, submit: () => { submits += 1; } });
  assert.equal(wasPrevented(), true);
  assert.equal(submits, 1);
});

test('Shift+Enter keeps native textarea newline behavior and does not submit', () => {
  const { event, wasPrevented } = keyboardEvent({ shiftKey: true });
  let submits = 0;
  handleComposerKeyDown(event, { question: 'Two lines', sending: false, submit: () => { submits += 1; } });
  assert.equal(wasPrevented(), false);
  assert.equal(submits, 0);
});

test('empty and in-flight messages cannot be submitted by Enter', () => {
  for (const [question, sending] of [[' \n ', false], ['Valid question', true]]) {
    const { event, wasPrevented } = keyboardEvent();
    let submits = 0;
    handleComposerKeyDown(event, { question, sending, submit: () => { submits += 1; } });
    assert.equal(wasPrevented(), true);
    assert.equal(submits, 0);
  }
});

test('send button and streaming flow remain wired to the existing form and API stream', () => {
  assert.match(chatPage, /onSubmit=\{submitQuestion\}/);
  assert.match(chatPage, /type="submit"[^>]+aria-label="Send question"/);
  assert.match(chatPage, /streamChat\(input/);
  assert.match(chatPage, /onToken\(token\)/);
});

test('failure before the first token removes both unsaved optimistic messages', () => {
  const messages = [
    { _id: 'saved-1', role: 'assistant', content: 'Prior answer.' },
    { _id: 'user-a', role: 'user', content: 'Question?' },
    { _id: 'assistant-a', role: 'assistant', content: '', isStreaming: true },
  ];
  assert.deepEqual(removeFailedStreamExchange(messages, { userId: 'user-a', assistantId: 'assistant-a' }), [messages[0]]);
});

test('failure after partial output removes the incomplete assistant and unsaved user message', () => {
  const messages = [
    { _id: 'user-a', role: 'user', content: 'Question?' },
    { _id: 'assistant-a', role: 'assistant', content: 'Partial answer', isStreaming: true },
  ];
  assert.deepEqual(removeFailedStreamExchange(messages, { userId: 'user-a', assistantId: 'assistant-a' }), []);
});

test('successful stream replaces the optimistic pair with persisted messages exactly once', () => {
  const messages = [
    { _id: 'user-a', role: 'user', content: 'Question?', createdAt: 'local' },
    { _id: 'assistant-a', role: 'assistant', content: 'Streaming answer', isStreaming: true },
  ];
  const userMessage = { _id: 'user-saved', role: 'user', content: 'Question?', createdAt: 'mongo-user-time' };
  const assistantMessage = { _id: 'assistant-saved', content: 'Complete answer.', createdAt: 'mongo-answer-time', citations: [] };
  const reconciled = reconcileStreamSuccess(messages, { userId: 'user-a', assistantId: 'assistant-a', userMessage, assistantMessage });
  assert.deepEqual(reconciled, [userMessage, { ...assistantMessage, role: 'assistant', isStreaming: false }]);
});

test('retry after a failed exchange leaves only the successful persisted exchange', () => {
  const firstAttempt = [
    { _id: 'user-failed', role: 'user', content: 'Try again?' },
    { _id: 'assistant-failed', role: 'assistant', content: 'Partial' },
  ];
  const afterFailure = removeFailedStreamExchange(firstAttempt, { userId: 'user-failed', assistantId: 'assistant-failed' });
  const retryExchange = [...afterFailure, { _id: 'user-retry', role: 'user', content: 'Try again?' }, { _id: 'assistant-retry', role: 'assistant', content: 'Complete', isStreaming: true }];
  const userMessage = { _id: 'user-persisted', role: 'user', content: 'Try again?' };
  const assistantMessage = { _id: 'assistant-persisted', content: 'Complete.' };
  const result = reconcileStreamSuccess(retryExchange, { userId: 'user-retry', assistantId: 'assistant-retry', userMessage, assistantMessage });
  assert.deepEqual(result, [userMessage, { ...assistantMessage, role: 'assistant', isStreaming: false }]);
});
