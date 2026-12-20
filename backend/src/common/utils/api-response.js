export const sendSuccess = (res, { statusCode = 200, message = 'Success', data = null } = {}) =>
  res.status(statusCode).json({ success: true, message, data });

export const sendCreated = (res, message, data = null) =>
  sendSuccess(res, { statusCode: 201, message, data });
