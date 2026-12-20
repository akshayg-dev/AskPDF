import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.middleware.js';
import { rateLimit } from '../../common/middleware/rate-limit.middleware.js';
import { requireTrustedOrigin } from '../../common/middleware/csrf.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import * as controller from './auth.controller.js';
import { changePasswordDto, loginDto, registerDto, updateUserDto } from './auth.dto.js';

const router = Router();
router.post('/register', rateLimit({ max: 8 }), validate(registerDto), controller.register);
router.post('/login', rateLimit({ max: 10 }), validate(loginDto), controller.login);
router.post('/refresh', rateLimit({ max: 30 }), requireTrustedOrigin, controller.refresh);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);
router.patch('/me', authenticate, validate(updateUserDto), controller.updateMe);
router.patch('/change-password', authenticate, validate(changePasswordDto), controller.changePassword);
export default router;
