import Pdf from '../models/Pdf.js';

export async function createPdf(req, res) {
  try {
    const { filename, uploadedBy, pages } = req.body;

    if (!filename && !uploadedBy) {
      return res
        .status(400)
        .json({ error: 'filename and uploadedBy are required' });
    }

    const newPdf = await Pdf.create({ filename, uploadedBy, pages });
    res.status(201).json(newPdf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create a PDF record' });
  }
}

export async function getAllPdfs(req, res) {
  try {
    const Pdfs = await Pdf.find();
    res.status(200).json(Pdfs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fecth PDFs' });
  }
}

export async function deletePdf(req, res) {
  try {
    const deleted = await Pdf.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'PDF not found' });
    }
    res.status(200).json({ message: 'PDF deleted', data: deleted });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete PDF' });
  }
}

export async function updatePdf(req, res) {
  try {
    const updated = await Pdf.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    if (!updated) {
      return res.status(404).json({ error: 'PDF not found' });
    }
    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update PDF' });
  }
}

export async function uploadPdf(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const newPdf = await Pdf.create({
      filename: req.file.filename,
      uploadedBy: req.body.uploadedBy,
      pages: 0,
    });

    res.status(201).json(newPdf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to upload PDF' });
  }
}
