import app from './app.js';
import { config } from './common/config/env.js';
import { connectDatabase, disconnectDatabase } from './common/config/database.js';

let server;
let shuttingDown = false;

const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`${signal} received; shutting down AskPDF backend`);

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    await disconnectDatabase();
  } catch (error) {
    console.error('Error during server shutdown:', error);
    process.exitCode = 1;
  }
};

const startServer = async () => {
  await connectDatabase();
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
  console.error('AskPDF backend startup failed:', error);
  process.exitCode = 1;
  await disconnectDatabase().catch((disconnectError) => {
    console.error('MongoDB cleanup after startup failure failed:', disconnectError);
  });
});
