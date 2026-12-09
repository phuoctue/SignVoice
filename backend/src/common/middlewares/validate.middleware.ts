import { Request, Response, NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { AppError } from '../errors/AppError';
import { ErrorCodes } from '../errors/errorCodes';

/**
 * Validation middleware factory
 * Validates request against Zod schema
 */
// Keep public validation messages stable across the Zod 4 issue-format changes.
const validationError: z.core.$ZodErrorMap = issue => {
  switch (issue.code) {
    case 'invalid_type': {
      if (issue.input === undefined) return 'Required';
      const received = issue.input === null ? 'null' : Array.isArray(issue.input) ? 'array'
        : Number.isNaN(issue.input) ? 'nan' : issue.expected === 'int' && typeof issue.input === 'number' ? 'float' : typeof issue.input;
      return `Expected ${issue.expected === 'int' ? 'integer' : issue.expected}, received ${received}`;
    }
    case 'invalid_value': {
      const values = issue.values.map(value => typeof value === 'string' ? `'${value}'` : String(value)).join(' | ');
      if (issue.inst instanceof z.ZodLiteral) return `Invalid literal value, expected ${JSON.stringify(issue.values[0])}`;
      return `Invalid enum value. Expected ${values}, received '${issue.input}'`;
    }
    case 'unrecognized_keys': return `Unrecognized key(s) in object: ${issue.keys.map(key => `'${key}'`).join(', ')}`;
    case 'invalid_format':
      if (issue.format === 'regex') return 'Invalid';
      if (issue.format === 'starts_with') return `Invalid input: must start with "${issue.prefix}"`;
      if (issue.format === 'ends_with') return `Invalid input: must end with "${issue.suffix}"`;
      return `Invalid ${issue.format}`;
    case 'too_small':
    case 'too_big': {
      const small = issue.code === 'too_small';
      const bound = small ? issue.minimum : issue.maximum;
      if (issue.origin === 'string' || issue.origin === 'array') {
        const name = issue.origin === 'string' ? 'String' : 'Array';
        const unit = issue.origin === 'string' ? 'character(s)' : 'element(s)';
        const comparison = issue.exact ? 'exactly' : small ? 'at least' : 'at most';
        return `${name} must contain ${comparison} ${bound} ${unit}`;
      }
      if (issue.origin === 'number' || issue.origin === 'int') {
        return `Number must be ${small ? 'greater' : 'less'} than${issue.inclusive ? ' or equal to' : ''} ${bound}`;
      }
      return undefined;
    }
    default: return undefined;
  }
};

export function validate(schema: z.ZodObject) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      }, {error: validationError});
      if (parsed.body !== undefined) req.body = parsed.body;
      if (parsed.query !== undefined) req.query = parsed.query as Request['query'];
      if (parsed.params !== undefined) req.params = parsed.params as Request['params'];
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.issues.map(err => {
          const path = err.path.slice(1).join('.'); // Remove 'body', 'query', or 'params' prefix
          return `${path}: ${err.message}`;
        });
        
        next(new AppError(
          messages.join(', '),
          400,
          ErrorCodes.VALIDATION_ERROR
        ));
        return;
      }
      next(error);
    }
  };
}
