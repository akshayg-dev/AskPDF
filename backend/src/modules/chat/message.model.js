import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema({
  sourceIndex: { type: Number, min: 0 },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  documentName: { type: String, required: true },
  chunkIndex: { type: Number, required: true },
  excerpt: { type: String, required: true },
  score: { type: Number, required: true },
}, { _id: false });

const messageSchema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 12000 },
  citations: { type: [citationSchema], default: [] },
}, { timestamps: true });

messageSchema.index({ conversation: 1, createdAt: 1 });
export default mongoose.models.Message || mongoose.model('Message', messageSchema);
