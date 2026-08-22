import express from 'express';
import { createPdf, getAllPdfs, deletePdf, updatePdf } from '../controllers/pdfController.js';

const router = express.Router();

router.post('/', createPdf);
router.get('/', getAllPdfs);
router.delete('/:id', deletePdf);
router.put('/:id', updatePdf);

export default router;
