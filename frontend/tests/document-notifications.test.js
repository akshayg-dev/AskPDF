import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationAutoDismiss, upsertDocumentNotification } from '../src/utils/document-notifications.js';

test('processing notices replace stale queued notices and deduplicate repeated progress updates', () => {
  const first = { _id: 'doc-1', title: 'Guide.pdf' };
  const second = { _id: 'doc-2', originalname: 'Notes.pdf' };
  let notifications = [];
  notifications = upsertDocumentNotification(notifications, first, 'queued');
  notifications = upsertDocumentNotification(notifications, second, 'queued');
  const duplicate = upsertDocumentNotification(notifications, first, 'queued');
  assert.equal(duplicate, notifications);
  notifications = upsertDocumentNotification(notifications, first, 'ready');
  assert.equal(notifications.length, 2);
  assert.equal(notifications.find(({ id }) => id === 'doc-1').message, 'Guide.pdf is ready to use');
  assert.equal(notifications.find(({ id }) => id === 'doc-2').status, 'queued');
});

test('queued and ready notices auto-dismiss, while failed processing stays until dismissed', () => {
  const scheduled = new Map();
  let nextId = 0;
  const dismissed = [];
  const autoDismiss = createNotificationAutoDismiss({
    setTimer(callback, delay) {
      const id = ++nextId;
      scheduled.set(id, { callback: () => { scheduled.delete(id); callback(); }, delay });
      return id;
    },
    clearTimer(id) { scheduled.delete(id); },
    onDismiss(id) { dismissed.push(id); },
  });

  assert.equal(autoDismiss.schedule('queued', 'queued'), true);
  assert.equal(scheduled.get(1).delay, 4500);
  assert.equal(autoDismiss.schedule('failed', 'failed'), false);
  assert.equal(scheduled.size, 1);
  scheduled.get(1).callback();
  assert.deepEqual(dismissed, ['queued']);

  autoDismiss.schedule('ready', 'ready');
  assert.equal(scheduled.get(2).delay, 4500);
  autoDismiss.dispose();
  assert.equal(scheduled.size, 0);
});
