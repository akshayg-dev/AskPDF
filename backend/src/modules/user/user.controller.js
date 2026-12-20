import * as service from './user.service.js';
import { sendSuccess } from '../../common/utils/api-response.js';

export const me = async (req, res) => sendSuccess(res, { data: { user: await service.getCurrentUser(req.user.id) } });
export const updateMe = async (req, res) => sendSuccess(res, { message: 'Profile updated', data: { user: await service.updateCurrentUser(req.user.id, req.body) } });
