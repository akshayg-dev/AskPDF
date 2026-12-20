import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.middleware.js';
import { rateLimit } from '../../common/middleware/rate-limit.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import { askQuestionDto, conversationIdDto } from './chat.dto.js';
import * as controller from './chat.controller.js';

const router = Router();
router.use(authenticate);
router.post('/', rateLimit({ windowMs: 60_000, max: 20 }), validate(askQuestionDto), controller.ask);
router.post('/stream', rateLimit({ windowMs: 60_000, max: 20 }), validate(askQuestionDto), controller.stream);
router.get('/conversations', controller.listConversations);
router.get('/conversations/:id/messages', validate(conversationIdDto, 'params'), controller.listMessages);
router.delete('/conversations/:id', validate(conversationIdDto, 'params'), controller.removeConversation);
export default router;
