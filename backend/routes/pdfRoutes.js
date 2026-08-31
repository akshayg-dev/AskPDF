import express from 'express';
import upload from '../middleware/upload.js';
import { createPdf, getAllPdfs, deletePdf, updatePdf, uploadPdf } from '../controllers/pdfController.js';

const router = express.Router();

router.post('/', createPdf);
router.get('/', getAllPdfs);
router.delete('/:id', deletePdf);
router.put('/:id', updatePdf);
router.post('/upload', upload.single('pdf'), uploadPdf);

export default router;
