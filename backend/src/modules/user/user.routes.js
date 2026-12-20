import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import { updateUserDto } from '../auth/auth.dto.js';
import * as controller from './user.controller.js';

const router = Router();
router.use(authenticate);
router.get('/me', controller.me);
router.patch('/me', validate(updateUserDto), controller.updateMe);
export default router;
