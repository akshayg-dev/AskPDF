import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.middleware.js';
import { rateLimit } from '../../common/middleware/rate-limit.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import { documentIdDto, paginationDto, renameDocumentDto } from './document.dto.js';
import { uploadPdfFile } from './document.upload.js';
import * as controller from './document.controller.js';

const router = Router();
router.use(authenticate);

// POST /upload remains available for the existing React upload flow.
router.post('/upload', rateLimit({ windowMs: 60_000, max: 12 }), uploadPdfFile, controller.upload);
router.post('/', rateLimit({ windowMs: 60_000, max: 12 }), uploadPdfFile, controller.upload);
router.get('/', validate(paginationDto, 'query'), controller.list);
router.get('/:id', validate(documentIdDto, 'params'), controller.get);
router.patch('/:id', validate(documentIdDto, 'params'), validate(renameDocumentDto), controller.rename);
router.put('/:id', validate(documentIdDto, 'params'), validate(renameDocumentDto), controller.rename);
router.post('/:id/reprocess', validate(documentIdDto, 'params'), controller.reprocess);
router.delete('/:id', validate(documentIdDto, 'params'), controller.remove);

export default router;
