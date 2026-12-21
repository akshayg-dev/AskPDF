import app from './app.js';
import { config } from './common/config/env.js';
import { connectDatabase, disconnectDatabase } from './common/config/database.js';
import { initializeStorage } from './integrations/storage/local-storage.js';
import { startDocumentQueue, closeDocumentQueue } from './queues/document.queue.js';
import { startDocumentWorker, closeDocumentWorker } from './queues/document.worker.js';
import { closeGeminiQuotaStore } from './integrations/ai/gemini.quota.js';

let server;
let shuttingDown = false;

const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`${signal} received; shutting down AskPDF backend`);

  const cleanupSteps = [
    async () => {
      if (server) await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
    closeDocumentWorker,
    closeDocumentQueue,
    closeGeminiQuotaStore,
    disconnectDatabase,
  ];
  for (const cleanup of cleanupSteps) {
    try {
      await cleanup();
    } catch (error) {
      console.error('Error during server shutdown:', error.name, error.message);
      process.exitCode = 1;
    }
  }
};

const startServer = async () => {
  await connectDatabase();
  await initializeStorage();
  await startDocumentQueue();
  await startDocumentWorker();
  if (shuttingDown) {
    await closeDocumentWorker();
    await closeDocumentQueue();
    await disconnectDatabase();
    return;
  }
  server = app.listen(config.port, () => {
    console.info(`AskPDF backend listening on port ${config.port}`);
  });

  server.on('error', (error) => {
    console.error('HTTP server error:', error);
    process.exitCode = 1;
    void shutdown('server error');
  });
};

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

startServer().catch(async (error) => {
  console.error('AskPDF backend startup failed:', error.name, error.code || '');
  process.exitCode = 1;
  await closeDocumentWorker().catch(() => {});
  await closeDocumentQueue().catch(() => {});
  await closeGeminiQuotaStore().catch(() => {});
  await disconnectDatabase().catch((disconnectError) => {
    console.error('MongoDB cleanup after startup failure failed:', disconnectError);
  });
});
