import multer from 'multer';
import { createStorageKey, storagePaths } from '../../integrations/storage/local-storage.js';
import fs from 'node:fs/promises';
import { config } from '../../common/config/env.js';
import { AppError } from '../../common/errors/app-error.js';

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => fs.mkdir(storagePaths.incoming, { recursive: true })
    .then(() => callback(null, storagePaths.incoming))
    .catch(callback),
  filename: (_req, _file, callback) => callback(null, `${createStorageKey()}.upload`),
});

const fileFilter = (_req, file, callback) => {
  if (file.mimetype !== 'application/pdf') return callback(AppError.badRequest('Only PDF files are allowed'));
  return callback(null, true);
};

export const uploadPdfFile = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.maxUploadBytes, files: 10 },
}).array('pdf', 10);
