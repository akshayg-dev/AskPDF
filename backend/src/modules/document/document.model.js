import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, trim: true, maxlength: 200 },
  filename: { type: String, required: true },
  originalname: { type: String, required: true, maxlength: 255 },
  filePath: { type: String, required: true },
  fileSize: { type: Number, required: true },
  textLength: { type: Number, default: 0 },
  pages: { type: Number, default: 0 },
  status: { type: String, enum: ['queued', 'processing', 'ready', 'failed', 'deleting'], default: 'queued', index: true },
  processingError: { type: String, default: null },
  chunkCount: { type: Number, default: 0 },
  vectorIndexed: { type: Boolean, default: false },
  progress: {
    stage: { type: String, enum: ['queued', 'extracting', 'chunking', 'embedding', 'quota_wait', 'indexing', 'completed', 'failed'], default: 'queued' },
    percent: { type: Number, default: 0, min: 0, max: 100 },
    totalPages: { type: Number, default: 0 },
    extractedPages: { type: Number, default: 0 },
    totalChunks: { type: Number, default: 0 },
    embeddedChunks: { type: Number, default: 0 },
    indexedVectors: { type: Number, default: 0 },
    startedAt: { type: Date, default: null },
    stageStartedAt: { type: Date, default: null },
    etaSeconds: { type: Number, default: null },
    updatedAt: { type: Date, default: Date.now },
  },
}, { timestamps: true, collection: 'pdfs' });

documentSchema.index({ owner: 1, createdAt: -1 });
documentSchema.index({ owner: 1, status: 1 });
export default mongoose.models.Document || mongoose.model('Document', documentSchema, 'pdfs');
