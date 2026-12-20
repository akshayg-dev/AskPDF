import { AppError } from '../errors/app-error.js';

// Schemas must implement safeParse (for example, a Zod schema).
export const validate = (schema, property = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[property]);

  if (!result.success) {
    const details = result.error.issues?.map(({ path, message }) => ({ path, message }));
    return next(AppError.badRequest('Request validation failed', details));
  }

    if (property === 'query') {
      req.validatedQuery = result.data;
    } else {
      req[property] = result.data;
    }
  return next();
};
