import * as service from './document.service.js';
import { sendSuccess } from '../../common/utils/api-response.js';

export const upload = async (req, res) => {
  const files = req.files || (req.file ? [req.file] : []);
  if (files.length === 0) return service.uploadDocument(req.user.id, undefined);

  const documents = [];
  const failures = [];
  for (const file of files) {
    try {
      documents.push(await service.uploadDocument(req.user.id, file));
    } catch (error) {
      failures.push({
        filename: file.originalname,
        status: error.statusCode || 500,
        message: error.statusCode >= 400 && error.statusCode < 500 ? error.message : 'Upload could not be queued',
      });
    }
  }
  const statusCode = failures.length === 0 ? 201 : documents.length > 0 ? 207 : failures.every(({ status }) => status < 500) ? 400 : 503;
  return sendSuccess(res, {
    statusCode,
    message: documents.length ? 'PDF files accepted for processing' : 'No PDF files were accepted',
    data: { documents, failures },
  });
};

export const list = async (req, res) => sendSuccess(res, {
  data: await service.listDocuments(req.user.id, req.validatedQuery || req.query),
});

export const get = async (req, res) => sendSuccess(res, {
  data: { document: await service.getDocument(req.user.id, req.params.id) },
});

export const rename = async (req, res) => sendSuccess(res, {
  message: 'Document renamed',
  data: { document: await service.renameDocument(req.user.id, req.params.id, req.body.title) },
});

export const remove = async (req, res) => {
  await service.removeDocument(req.user.id, req.params.id);
  return sendSuccess(res, { message: 'Document deleted', data: null });
};

export const reprocess = async (req, res) => sendSuccess(res, {
  message: 'Document queued for reprocessing',
  data: { document: await service.reprocessDocument(req.user.id, req.params.id) },
});
