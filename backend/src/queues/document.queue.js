import { Queue } from 'bullmq';
import { DOCUMENT_PROCESSING_QUEUE } from '../common/constants/queue.js';
import { redisConnection } from './redis.connection.js';
import { isQueueInstanceReady } from './readiness.js';

let queue;

export const startDocumentQueue = async () => {
  queue = new Queue(DOCUMENT_PROCESSING_QUEUE, {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 86400, count: 1000 },
      removeOnFail: { age: 604800, count: 5000 },
    },
  });
  queue.on('error', (error) => console.error('Document queue error:', error.message));
  await queue.waitUntilReady();
};

export const enqueueDocumentProcessing = async (documentId) => {
  if (!queue) throw new Error('Document processing queue is not ready');
  const existing = await queue.getJob(documentId);
  if (existing) {
    const state = await existing.getState();
    if (state === 'failed' || state === 'completed') await existing.remove();
    else return existing;
  }
  await queue.add('process-pdf', { documentId }, { jobId: documentId });
};

export const closeDocumentQueue = async () => {
  if (!queue) return;
  await queue.close();
  queue = undefined;
};

export const isDocumentQueueReady = () => isQueueInstanceReady(queue);
