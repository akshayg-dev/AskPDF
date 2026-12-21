import multer from 'multer';
import { createStorageKey, storagePaths } from '../../integrations/storage/local-storage.js';
import fs from 'node:fs/promises';
import { config } from '../../common/config/env.js';

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => fs.mkdir(storagePaths.incoming, { recursive: true })
    .then(() => callback(null, storagePaths.incoming))
    .catch(callback),
  filename: (_req, _file, callback) => callback(null, `${createStorageKey()}.upload`),
});

export const uploadPdfFile = multer({
  storage,
  limits: { fileSize: config.maxUploadBytes, files: 10 },
}).array('pdf', 10);
