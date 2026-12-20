import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  documentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],
  lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true });

conversationSchema.index({ owner: 1, lastMessageAt: -1 });
export default mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
