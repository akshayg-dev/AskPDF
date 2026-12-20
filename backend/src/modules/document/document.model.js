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
}, { timestamps: true, collection: 'pdfs' });

documentSchema.index({ owner: 1, createdAt: -1 });
documentSchema.index({ owner: 1, status: 1 });
export default mongoose.models.Document || mongoose.model('Document', documentSchema, 'pdfs');
