import cors from 'cors';
import express from 'express';
import { config } from './common/config/env.js';
import { AppError } from './common/errors/app-error.js';
import { errorHandler, notFoundHandler } from './common/middleware/error.middleware.js';
import { sendSuccess } from './common/utils/api-response.js';
import documentRoutes from './modules/document/document.routes.js';

const app = express();

app.use(cors({
  origin(origin, callback) {
    if (!origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin.replace(/\/$/, ''))) {
      return callback(null, true);
    }

    return callback(AppError.badRequest('Origin is not allowed by CORS'));
  },
}));
app.use(express.json());

app.get('/', (_req, res) => sendSuccess(res, { message: 'AskPDF backend is alive' }));
app.get('/health', (_req, res) => sendSuccess(res, { message: 'Service is healthy' }));

// Preserve the existing PDF endpoint URLs during the foundation phase.
app.use('/api', documentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
