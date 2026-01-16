import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';

/**
 * Error Handler Middleware
 * Catches all errors and returns consistent error format
 * 
 * Why consistent errors matter:
 * - Clients know what to expect
 * - Easy to debug
 * - Professional appearance
 * - Never expose internal details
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
    stack: error.stack,
    path: req.path,
    method: req.method,
    user_id: req.user?.user_id,
  });

  // Don't expose sensitive error details to client
  const response: any = {
    error: error.message || 'Internal server error',
    code: error.code || 'INTERNAL_ERROR',
    requestId,
  };

  // In development, include stack trace (helpful for debugging)
  if (process.env.NODE_ENV === 'development') {
    response.stack = error.stack;
  }

  res.status(statusCode).json(response);
};

/**
 * 404 Not Found Handler
 * Called when no route matches
 */
export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({
    error: 'Route not found',
    code: 'ROUTE_NOT_FOUND',
    path: req.path,
    method: req.method,
  });
};
