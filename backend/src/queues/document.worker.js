import { UnrecoverableError, Worker } from 'bullmq';
import Document from '../modules/document/document.model.js';
import { processPdfDocument } from '../modules/document/document.processor.js';
import { updateDocumentProgress } from '../modules/document/document.service.js';
import { DOCUMENT_PROCESSING_QUEUE } from '../common/constants/queue.js';
import { redisConnection } from './redis.connection.js';
import { isWorkerInstanceReady } from './readiness.js';

let worker;

export const createDocumentJobProcessor = ({
  processDocument = processPdfDocument,
  rateLimit = (duration) => worker.rateLimit(duration),
  rateLimitError = () => Worker.RateLimitError(),
  random = Math.random,
} = {}) => async (job) => {
  try {
    return await processDocument(job.data.documentId);
  } catch (error) {
    if (error.permanent) throw new UnrecoverableError(error.message);
    if (error.retryable) {
      await updateDocumentProgress(job.data.documentId, { stage: 'quota_wait', etaSeconds: null }).catch(() => {});
      const exponent = Math.min(6, Math.max(0, (job.attemptsStarted || 1) - 1));
      const exponentialMs = Math.min(60_000, 1000 * (2 ** exponent));
      const jitterMs = Math.floor(random() * Math.max(1, exponentialMs * 0.25));
      await rateLimit(Math.max(error.retryAfterMs || 0, exponentialMs + jitterMs));
      throw rateLimitError();
    }
    throw error;
  }
};

export const startDocumentWorker = async () => {
  worker = new Worker(DOCUMENT_PROCESSING_QUEUE, createDocumentJobProcessor(), {
    connection: redisConnection,
    concurrency: 2,
    limiter: { max: 1, duration: 1 },
  });
  worker.on('error', (error) => console.error('Document worker error:', error.message));
  worker.on('failed', async (job, error) => {
    console.error(`Document job ${job?.id || 'unknown'} failed:`, error.message);
    if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
      await Document.findOneAndUpdate({
        _id: job.data.documentId,
        status: { $in: ['queued', 'processing'] },
      }, {
        // A timed-out upsert may have succeeded remotely; keep cleanup enabled.
        $set: { status: 'failed', processingError: 'Document processing failed after retries', vectorIndexed: true, 'progress.stage': 'failed', 'progress.etaSeconds': null, 'progress.updatedAt': new Date() },
      }).catch((dbError) => console.error('Could not persist terminal document failure:', dbError.message));
    }
  });
  await worker.waitUntilReady();
};

export const isDocumentWorkerReady = () => isWorkerInstanceReady(worker);

export const closeDocumentWorker = async () => {
  if (!worker) return;
  await worker.close();
  worker = undefined;
};
