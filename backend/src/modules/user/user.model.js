import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  passwordHash: { type: String, required: true, select: false },
  refreshTokenHash: { type: String, select: false, index: true },
  refreshTokenExpiresAt: { type: Date, select: false },
}, { timestamps: true });

export default mongoose.models.User || mongoose.model('User', userSchema);
