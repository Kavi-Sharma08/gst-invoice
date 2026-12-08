import mongoose from 'mongoose';
import { AppError } from '../shared/errors/app-error.js';

/**
 * Validates request data against a Zod schema.
 * @param {import('zod').ZodSchema} schema
 * @param {'body'|'query'|'params'} [target='body']
 */
export function validate(schema, target = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const issues = result.error?.issues || result.error?.errors || [];
      const details = issues.map((err) => ({
        path: err.path.join('.'),
        message: err.message
      }));
      const fields = {};
      issues.forEach((err) => {
        const key = err.path.join('.');
        if (key && !fields[key]) {
          fields[key] = err.message;
        }
      });
      const firstMsg = details[0]?.message;
      const summary = firstMsg ? `Validation failed: ${firstMsg}` : 'Validation failed';
      return next(new AppError(summary, 400, 'VALIDATION_ERROR', details, fields));
    }
    // req.query and req.params are read-only getters in some Node/router versions;
    // mutate their properties in-place rather than replacing the reference.
    if (target === 'body') {
      req.body = result.data;
    } else {
      // Clear existing keys then copy parsed (coerced/defaulted) values in-place
      Object.keys(req[target]).forEach((k) => { delete req[target][k]; });
      Object.assign(req[target], result.data);
    }
    next();
  };
}

/**
 * Express router.param middleware to validate 24-character hexadecimal MongoDB ObjectIds.
 * Returns 400 INVALID_ID if parameter is not a valid ObjectId.
 */
export function validateObjectId(paramName = 'id') {
  return (req, res, next, val) => {
    const id = val || req.params[paramName];
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return next(new AppError(`Invalid identifier format: ${id}`, 400, 'INVALID_ID'));
    }
    next();
  };
}
