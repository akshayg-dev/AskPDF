import { Worker } from 'bullmq';
import Document from '../modules/document/document.model.js';
import { processPdfDocument } from '../modules/document/document.processor.js';
import { DOCUMENT_PROCESSING_QUEUE } from '../common/constants/queue.js';
import { redisConnection } from './redis.connection.js';
import { isWorkerInstanceReady } from './readiness.js';

let worker;

export const startDocumentWorker = async () => {
  worker = new Worker(DOCUMENT_PROCESSING_QUEUE, (job) => processPdfDocument(job.data.documentId), {
    connection: redisConnection,
    concurrency: 2,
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
        $set: { status: 'failed', processingError: 'Document processing failed after retries', vectorIndexed: true },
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
