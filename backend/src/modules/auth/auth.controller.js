import * as authService from './auth.service.js';
import * as userService from '../user/user.service.js';
import { sendCreated, sendSuccess } from '../../common/utils/api-response.js';

const setRefresh = (res, token) => res.cookie('refreshToken', token, authService.refreshCookieOptions);
const clearRefresh = (res) => {
  const { maxAge, ...options } = authService.refreshCookieOptions;
  res.clearCookie('refreshToken', options);
};

export const register = async (req, res) => sendCreated(res, 'Account created', { user: await authService.register(req.body) });
export const login = async (req, res) => {
  const result = await authService.login(req.body);
  setRefresh(res, result.refreshToken);
  return sendSuccess(res, { message: 'Login successful', data: { user: result.user, accessToken: result.accessToken } });
};
export const refresh = async (req, res) => {
  const result = await authService.refresh(authService.readRefreshCookie(req));
  setRefresh(res, result.refreshToken);
  return sendSuccess(res, { message: 'Token refreshed', data: { accessToken: result.accessToken } });
};
export const logout = async (req, res) => {
  await authService.logout(req.user.id);
  clearRefresh(res);
  return sendSuccess(res, { message: 'Logged out' });
};
export const me = async (req, res) => sendSuccess(res, { data: { user: await userService.getCurrentUser(req.user.id) } });
export const updateMe = async (req, res) => sendSuccess(res, { message: 'Profile updated', data: { user: await userService.updateCurrentUser(req.user.id, req.body) } });
export const changePassword = async (req, res) => {
  await authService.changePassword(req.user.id, req.body);
  clearRefresh(res);
  return sendSuccess(res, { message: 'Password changed; sign in again' });
};
