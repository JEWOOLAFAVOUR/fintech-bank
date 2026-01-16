import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import logger from '../utils/logger';

// Extend Express Request type to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        user_id: string;
        email: string;
        role: string;
      };
      requestId?: string;
    }
  }
}

/**
 * Authentication Middleware
 * Validates JWT token from Authorization header
 * 
 * How it works:
 * 1. Client sends: Authorization: Bearer eyJhbGc...
 * 2. We extract the token
 * 3. Verify signature (ensures no tampering)
 * 4. Check expiration (token must not be expired)
 * 5. Extract user info from token
 * 6. Pass to next middleware/route handler
 */
export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Missing or invalid authorization header',
        code: 'AUTH_001',
      });
    }

    const token = authHeader.substring(7); // Remove "Bearer " prefix

    // Verify token signature and expiration
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret') as any;

    // Attach user to request
    req.user = {
      user_id: decoded.user_id,
      email: decoded.email,
      role: decoded.role,
    };

    logger.debug('User authenticated', { user_id: req.user.user_id });
    next();
  } catch (error: any) {
    logger.error('Token verification failed', { error: error.message });

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'Token expired',
        code: 'AUTH_002',
      });
    }

    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        error: 'Invalid token',
        code: 'AUTH_003',
      });
    }

    return res.status(500).json({
      error: 'Authentication failed',
      code: 'AUTH_999',
    });
  }
};

/**
 * Optional Auth Middleware
 * Allows requests with or without token
 * But validates if token is provided
 */
export const optionalAuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret') as any;
      req.user = {
        user_id: decoded.user_id,
        email: decoded.email,
        role: decoded.role,
      };
    }
  } catch (error) {
    logger.warn('Optional token validation failed, proceeding without auth');
  }
  next();
};
