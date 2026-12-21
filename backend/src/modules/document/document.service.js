import fs from 'node:fs/promises';
import path from 'node:path';
import Document from './document.model.js';
import { AppError } from '../../common/errors/app-error.js';
import { enqueueDocumentProcessing } from '../../queues/document.queue.js';
import { commitUpload, createStorageKey, removeFile } from '../../integrations/storage/local-storage.js';
import { deleteDocumentVectors } from '../../integrations/vector-store/qdrant.client.js';
import { validatePdfUpload } from './document.validation.js';
import { calculateDocumentProgress } from './document.progress.js';

const ownedDocument = (ownerId, id) => Document.findOne({ _id: id, owner: ownerId });

export const uploadDocument = async (ownerId, file) => {
  if (!file) throw AppError.badRequest('PDF file is required');

  const temporaryFile = path.basename(file.filename);
  try {
    validatePdfUpload(file);
  } catch (error) {
    await removeFile(temporaryFile, { temporary: true });
    throw error;
  }
  let header;
  try {
    const prefix = await fs.open(file.path, 'r');
    try {
      header = Buffer.alloc(1024);
      const { bytesRead } = await prefix.read(header, 0, header.length, 0);
      header = header.subarray(0, bytesRead);
    } finally {
      await prefix.close();
    }
  } catch (error) {
    await removeFile(temporaryFile, { temporary: true }).catch(() => {});
    throw error;
  }
  if (!header.includes(Buffer.from('%PDF-'))) {
    await removeFile(temporaryFile, { temporary: true });
    throw AppError.badRequest('Uploaded file is not a valid PDF');
  }

  const storageKey = createStorageKey();
  let document;
  let committed = false;
  const safeName = path.posix.basename(file.originalname.replace(/\\/g, '/'));
  try {
    await commitUpload(file.path, storageKey);
    committed = true;
    document = await Document.create({
      owner: ownerId,
      title: path.parse(safeName).name.slice(0, 200),
      filename: storageKey,
      originalname: safeName.slice(0, 255),
      filePath: storageKey,
      fileSize: file.size,
      status: 'queued',
    });
    await enqueueDocumentProcessing(document._id.toString());
    return document;
  } catch (error) {
    if (document) await Document.deleteOne({ _id: document._id }).catch(() => {});
    if (committed) await removeFile(storageKey).catch(() => {});
    else await removeFile(temporaryFile, { temporary: true }).catch(() => {});
    throw error;
  }
};

export const listDocuments = async (ownerId, { page = 1, limit = 20 } = {}) => {
  const currentPage = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
  const filter = { owner: ownerId };
  const [documents, total] = await Promise.all([
    Document.find(filter).sort({ createdAt: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize),
    Document.countDocuments(filter),
  ]);
  return { documents, pagination: { total, page: currentPage, limit: pageSize, totalPages: Math.ceil(total / pageSize) } };
};

export const getDocument = async (ownerId, id) => {
  const document = await ownedDocument(ownerId, id);
  if (!document) throw AppError.notFound('Document not found');
  return document;
};

export const renameDocument = async (ownerId, id, title) => {
  const document = await Document.findOneAndUpdate(
    { _id: id, owner: ownerId }, { $set: { title } }, { returnDocument: 'after', runValidators: true },
  );
  if (!document) throw AppError.notFound('Document not found');
  return document;
};

export const reprocessDocument = async (ownerId, id) => {
  const document = await Document.findOneAndUpdate(
    { _id: id, owner: ownerId, status: 'failed' },
    { $set: { status: 'queued', processingError: null, progress: { stage: 'queued', percent: 0, totalPages: 0, extractedPages: 0, totalChunks: 0, embeddedChunks: 0, indexedVectors: 0, startedAt: null, stageStartedAt: null, etaSeconds: null, updatedAt: new Date() } } },
    { returnDocument: 'after' },
  );
  if (!document) throw AppError.conflict('Only failed documents can be reprocessed');
  try {
    await enqueueDocumentProcessing(document._id.toString());
    return document;
  } catch (error) {
    await Document.findByIdAndUpdate(document._id, { $set: { status: 'failed' } });
    throw error;
  }
};

export const removeDocument = async (ownerId, id) => {
  const document = await Document.findOneAndUpdate(
    { _id: id, owner: ownerId },
    { $set: { status: 'deleting' } },
    { returnDocument: 'after' },
  );
  if (!document) throw AppError.notFound('Document not found');

  try {
    // Delete unconditionally to cover a worker upsert racing with this request.
    await deleteDocumentVectors(document._id.toString(), ownerId.toString());
  } catch (error) {
    await Document.findByIdAndUpdate(document._id, { $set: { status: 'failed', processingError: 'Cleanup is pending' } });
    throw error;
  }
  try {
    await removeFile(document.filePath);
  } catch (error) {
    await Document.findByIdAndUpdate(document._id, { $set: { status: 'failed', processingError: 'Storage cleanup is pending' } });
    throw error;
  }
  await Document.deleteOne({ _id: document._id, owner: ownerId });
  return document;
};

export const markDocumentProcessing = (id) => Document.findOneAndUpdate(
  { _id: id, status: { $in: ['queued', 'processing'] } },
  { $set: { status: 'processing', processingError: null, 'progress.stage': 'extracting', 'progress.percent': 0, 'progress.totalPages': 0, 'progress.extractedPages': 0, 'progress.totalChunks': 0, 'progress.embeddedChunks': 0, 'progress.indexedVectors': 0, 'progress.startedAt': new Date(), 'progress.stageStartedAt': new Date(), 'progress.etaSeconds': null, 'progress.updatedAt': new Date() } },
  { returnDocument: 'after' },
);
export const markDocumentReady = (id, { textLength, pages, chunkCount }) => Document.findOneAndUpdate(
  { _id: id, status: 'processing' },
  { $set: { status: 'ready', textLength, pages, chunkCount, vectorIndexed: true, processingError: null, progress: { stage: 'completed', percent: 100, totalPages: pages, extractedPages: pages, totalChunks: chunkCount, embeddedChunks: chunkCount, indexedVectors: chunkCount, etaSeconds: 0, updatedAt: new Date() } } },
  { returnDocument: 'after' },
);
export const processableDocument = (id) => Document.findOne({ _id: id, status: 'processing' });

export const updateDocumentProgress = async (id, patch) => {
  const document = await Document.findOne({ _id: id, status: 'processing' }).select('progress').lean();
  if (!document) return null;
  const current = document.progress || {};
  const stageChanged = patch.stage && patch.stage !== current.stage;
  const progress = calculateDocumentProgress({ ...current, ...patch, ...(stageChanged ? { stageStartedAt: new Date() } : {}), updatedAt: new Date() });
  return Document.findOneAndUpdate({ _id: id, status: 'processing' }, { $set: { progress } }, { returnDocument: 'after' }).select('progress');
};
