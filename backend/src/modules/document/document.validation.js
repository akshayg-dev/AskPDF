import { config } from '../../common/config/env.js';
import { AppError } from '../../common/errors/app-error.js';

export const validatePdfUpload = (file, maxBytes = config.maxUploadBytes) => {
  if (!file) throw AppError.badRequest('PDF file is required');
  if (!Number.isInteger(file.size) || file.size < 0 || file.size > maxBytes) {
    throw AppError.badRequest('PDF exceeds the 10 MB per-file upload limit');
  }
  if (file.mimetype !== 'application/pdf') throw AppError.badRequest('Only PDF files are allowed');
};
