import mongoose from 'mongoose';

const pdfSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    uploadedBy: { type: String, required: true },
    pages: { type: Number, default: 0 },
    extractedText: { type: String, default: '' },
  },
  { timestamps: true },
);

const Pdf = mongoose.model('Pdf', pdfSchema);

export default Pdf;
