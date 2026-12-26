import cors from 'cors';
import express from 'express';
import { config } from './common/config/env.js';
import { AppError } from './common/errors/app-error.js';
import { errorHandler, notFoundHandler } from './common/middleware/error.middleware.js';
import { sendSuccess } from './common/utils/api-response.js';
import documentRoutes from './modules/document/document.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import chatRoutes from './modules/chat/chat.routes.js';
import userRoutes from './modules/user/user.routes.js';
import mongoose from 'mongoose';
import { isDocumentQueueReady } from './queues/document.queue.js';
import { isDocumentWorkerReady } from './queues/document.worker.js';

const app = express();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin.replace(/\/$/, ''))) {
      return callback(null, true);
    }

    return callback(AppError.badRequest('Origin is not allowed by CORS'));
  },
}));

// frontend will send the json, so we parse the json and makes the resulting js object available through req.body
app.use(express.json({ limit: '100kb' }));

app.get('/', (_req, res) => sendSuccess(res, { message: 'AskPDF backend is alive' }));
app.get('/health', (_req, res) => sendSuccess(res, { message: 'Service is healthy' }));
app.get('/ready', async (_req, res) => {
  const [queueReady, workerReady] = await Promise.all([isDocumentQueueReady(), isDocumentWorkerReady()]);
  const ready = mongoose.connection.readyState === 1 && queueReady && workerReady;
  return res.status(ready ? 200 : 503).json({ success: ready, message: ready ? 'Dependencies are ready' : 'One or more dependencies are unavailable' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/chat', chatRoutes);
// Keep existing /api/upload and /api collection/detail routes while adding /api/documents.
app.use('/api/documents', documentRoutes);
app.use('/api', documentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
