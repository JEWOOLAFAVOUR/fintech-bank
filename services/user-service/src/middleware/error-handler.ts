import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';

/**
 * Error Handler Middleware
 */
export const errorHandler = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const statusCode = error.statusCode || error.status || 500;
  const requestId = req.requestId || 'unknown';

  logger.error('Request failed', {
    requestId,
    statusCode,
    message: error.message,
    code: error.code,
    path: req.path,
    method: req.method,
  });

  const response: any = {
    error: error.message || 'Internal server error',
    code: error.code || 'INTERNAL_ERROR',
    requestId,
  };

  if (process.env.NODE_ENV === 'development') {
    response.stack = error.stack;
  }

  res.status(statusCode).json(response);
};
