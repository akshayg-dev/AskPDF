import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  titleSource: { type: String, enum: ['fallback', 'generated', 'manual'], default: 'manual' },
  titleGenerationStatus: { type: String, enum: ['pending', 'complete', 'failed'], default: 'complete' },
  pinned: { type: Boolean, default: false, index: true },
  documentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],
  lastMessageAt: { type: Date },
}, { timestamps: true });

conversationSchema.index({ owner: 1, lastMessageAt: -1 });
conversationSchema.index({ owner: 1, pinned: -1, lastMessageAt: -1 });
export default mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
