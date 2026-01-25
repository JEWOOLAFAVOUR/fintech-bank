import { Request, Response, NextFunction } from "express";
import Joi from "joi";
import logger from "../utils/logger";
import { UserService } from "../services/user.service";

/**
 * User Controller
 * Handles HTTP requests and responses
 */
export class UserController {
  /**
   * Register endpoint: POST /auth/register
   * Body: { email, password, firstName, lastName }
   * Response: { user_id, email, first_name, ... }
   */
  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, password, firstName, lastName } = req.body;

      // Validate input
      const schema = Joi.object({
        email: Joi.string().email().required(),
        password: Joi.string().min(8).required(),
        firstName: Joi.string().required(),
        lastName: Joi.string().required(),
      });

      const { error, value } = schema.validate({
        email,
        password,
        firstName,
        lastName,
      });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }
      // registering

      // Register user
      const user = await UserService.register(
        email,
        password,
        firstName,
        lastName,
      );

      res.status(201).json({
        success: true,
        user,
      });
    } catch (error: any) {
      logger.error("Register endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Login endpoint: POST /auth/login
   * Body: { email, password }
   * Response: { token, user }
   */
  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, password } = req.body;

      // Validate input
      const schema = Joi.object({
        email: Joi.string().email().required(),
        password: Joi.string().required(),
      });

      const { error } = schema.validate({ email, password });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }

      // Login user
      const result = await UserService.login(email, password);

      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error: any) {
      logger.error("Login endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Get profile: GET /profile
   * Requires authentication
   */
  static async getProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.user_id;

      if (!userId) {
        return res.status(401).json({
          error: "Unauthorized",
          code: "UNAUTHORIZED",
        });
      }

      const user = await UserService.getUserById(userId);

      res.status(200).json({
        success: true,
        user,
      });
    } catch (error: any) {
      logger.error("Get profile endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Verify KYC: POST /kyc/verify
   * Requires authentication
   */
  static async verifyKYC(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.user_id;
      const { documentUrl, documentId } = req.body;

      if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const schema = Joi.object({
        documentUrl: Joi.string().required(),
        documentId: Joi.string().required(),
      });

      const { error } = schema.validate({ documentUrl, documentId });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }

      const result = await UserService.verifyKYC(
        userId,
        documentUrl,
        documentId,
      );

      res.status(200).json({
        success: true,
        user: result,
      });
    } catch (error: any) {
      logger.error("KYC verification endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Request OTP: POST /auth/request-otp
   * Body: { email }
   * Response: { success, message }
   */
  static async requestOTP(req: Request, res: Response, next: NextFunction) {
    try {
      const { email } = req.body;

      // Validate input
      const schema = Joi.object({
        email: Joi.string().email().required(),
      });

      const { error } = schema.validate({ email });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }

      // Request OTP
      const result = await UserService.requestOTP(email);

      res.status(200).json({
        success: true,
        message: "OTP sent to your email",
        ...result,
      });
    } catch (error: any) {
      logger.error("Request OTP endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Verify OTP: POST /auth/verify-otp
   * Body: { email, otp }
   * Response: { token, user }
   */
  static async verifyOTP(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, otp } = req.body;

      // Validate input
      const schema = Joi.object({
        email: Joi.string().email().required(),
        otp: Joi.string().length(6).required(),
      });

      const { error } = schema.validate({ email, otp });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }

      // Verify OTP
      const result = await UserService.verifyOTP(email, otp);

      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error: any) {
      logger.error("Verify OTP endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Update Profile: PUT /profile
   * Requires authentication
   */
  static async updateProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.user_id;
      const { firstName, lastName, phone } = req.body;

      if (!userId) {
        return res.status(401).json({
          error: "Unauthorized",
          code: "UNAUTHORIZED",
        });
      }

      const schema = Joi.object({
        firstName: Joi.string().optional(),
        lastName: Joi.string().optional(),
        phone: Joi.string().optional(),
      });

      const { error } = schema.validate({ firstName, lastName, phone });

      if (error) {
        return res.status(400).json({
          error: error.details[0].message,
          code: "VALIDATION_ERROR",
        });
      }

      const user = await UserService.updateProfile(userId, {
        firstName,
        lastName,
        phone,
      });

      res.status(200).json({
        success: true,
        user,
      });
    } catch (error: any) {
      logger.error("Update profile endpoint error", { error: error.message });
      next(error);
    }
  }

  /**
   * Get KYC Status: GET /kyc/status
   * Requires authentication
   */
  static async getKYCStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.user_id;

      if (!userId) {
        return res.status(401).json({
          error: "Unauthorized",
          code: "UNAUTHORIZED",
        });
      }

      const status = await UserService.getKYCStatus(userId);

      res.status(200).json({
        success: true,
        ...status,
      });
    } catch (error: any) {
      logger.error("Get KYC status endpoint error", { error: error.message });
      next(error);
    }
  }
}
