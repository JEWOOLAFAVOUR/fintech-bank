import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';

/**
 * Request ID Middleware
 * Gives each request a unique ID for tracing through logs
 * 
 * Why this matters:
 * - Payment A calls User Service, then Wallet Service
 * - If something goes wrong, can track entire flow
 * - Same request_id appears in logs of all services
 * - Easy to correlate logs: grep "req_12345" logs/*
 */
export const requestIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // Check if request already has ID (from client)
  const requestId = req.headers['x-request-id'] as string || uuidv4();
  req.requestId = requestId;

  // Add to response header so client can track
  res.setHeader('X-Request-ID', requestId);

  // Log incoming request
  logger.info('Incoming request', {
    requestId,
    method: req.method,
    path: req.path,
    ip: req.ip,
    user_id: req.user?.user_id,
  });

  // Log response when sent
  const originalSend = res.send;
  res.send = function (data: any) {
    logger.info('Response sent', {
      requestId,
      statusCode: res.statusCode,
      method: req.method,
      path: req.path,
    });
    return originalSend.call(this, data);
  };

  next();
};
