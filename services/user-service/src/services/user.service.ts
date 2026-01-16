import bcrypt from "bcrypt";
import jwt, { SignOptions } from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import logger from "../utils/logger";
import { query, transaction } from "../db/connection";
import { OTPGenerator } from "../models/OTP";

/**
 * User Service
 * Business logic for user management
 */
export class UserService {
  /**
   * Register new user
   * Steps:
   * 1. Validate input
   * 2. Check email doesn't exist
   * 3. Hash password (bcrypt)
   * 4. Insert into database
   * 5. Return user (without password)
   */
  static async register(
    email: string,
    password: string,
    firstName: string,
    lastName: string
  ) {
    try {
      // Check email exists
      const existingUser = await query(
        "SELECT id FROM users WHERE email = $1",
        [email]
      );

      if (existingUser.length > 0) {
        throw {
          statusCode: 409,
          message: "Email already registered",
          code: "USER_EMAIL_EXISTS",
        };
      }

      // Hash password (10 rounds = ~100ms, good balance)
      const passwordHash = await bcrypt.hash(password, 10);

      // Create user
      const userId = uuidv4();
      const createdAt = new Date();

      const users = await query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, kyc_status, account_status, role, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, email, first_name, last_name, role, kyc_status, created_at`,
        [
          userId,
          email,
          passwordHash,
          firstName,
          lastName,
          "pending",
          "active",
          "consumer",
          createdAt,
          createdAt,
        ]
      );

      const user = users[0];

      logger.info("User registered successfully", {
        user_id: user.id,
        email: user.email,
      });

      return {
        user_id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        kyc_status: user.kyc_status,
        created_at: user.created_at,
      };
    } catch (error: any) {
      logger.error("Registration failed", { error: error.message, email });
      throw error;
    }
  }

  /**
   * Login user
   * Steps:
   * 1. Find user by email
   * 2. Compare password
   * 3. Generate JWT token
   * 4. Return token + user info
   */
  static async login(email: string, password: string) {
    try {
      // Find user
      const users = await query(
        "SELECT id, email, password_hash, first_name, last_name, role, kyc_status, account_status FROM users WHERE email = $1",
        [email]
      );

      if (users.length === 0) {
        throw {
          statusCode: 401,
          message: "Invalid email or password",
          code: "AUTH_INVALID_CREDENTIALS",
        };
      }

      const user = users[0];

      // Check if account is active
      if (user.account_status !== "active") {
        throw {
          statusCode: 403,
          message: "Account is not active",
          code: "ACCOUNT_INACTIVE",
        };
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(
        password,
        user.password_hash
      );

      if (!isPasswordValid) {
        logger.warn("Invalid password attempt", { email });
        throw {
          statusCode: 401,
          message: "Invalid email or password",
          code: "AUTH_INVALID_CREDENTIALS",
        };
      }

      // Generate JWT token
      const jwtSecret: string = process.env.JWT_SECRET || "dev-secret-key";
      const expiresIn: string = process.env.JWT_EXPIRY || "24h";
      const token = jwt.sign(
        {
          user_id: user.id,
          email: user.email,
          role: user.role,
        },
        jwtSecret,
        {
          expiresIn,
        } as any
      );

      logger.info("User logged in successfully", {
        user_id: user.id,
        email: user.email,
      });

      return {
        token,
        user: {
          user_id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          kyc_status: user.kyc_status,
        },
      };
    } catch (error: any) {
      logger.error("Login failed", { error: error.message, email });
      throw error;
    }
  }

  /**
   * Get user by ID
   */
  static async getUserById(userId: string) {
    try {
      const users = await query(
        "SELECT id, email, first_name, last_name, role, kyc_status, account_status, created_at FROM users WHERE id = $1",
        [userId]
      );

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
          code: "USER_NOT_FOUND",
        };
      }

      return users[0];
    } catch (error: any) {
      logger.error("Failed to get user", { error: error.message, userId });
      throw error;
    }
  }

  /**
   * Verify KYC
   * Mock implementation - just updates status
   */
  static async verifyKYC(
    userId: string,
    documentUrl: string,
    documentId: string
  ) {
    try {
      // Simulate KYC verification (random pass/fail for demo)
      const isApproved = Math.random() > 0.1; // 90% approval rate

      const status = isApproved ? "approved" : "rejected";
      const verifiedAt = isApproved ? new Date() : null;

      const users = await query(
        `UPDATE users 
         SET kyc_status = $1, kyc_verified_at = $2, kyc_document_url = $3, kyc_document_id = $4, updated_at = NOW()
         WHERE id = $5
         RETURNING id, email, kyc_status, kyc_verified_at`,
        [status, verifiedAt, documentUrl, documentId, userId]
      );

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
        };
      }

      const user = users[0];

      logger.info("KYC verification completed", {
        user_id: user.id,
        kyc_status: user.kyc_status,
      });

      return user;
    } catch (error: any) {
      logger.error("KYC verification failed", { error: error.message, userId });
      throw error;
    }
  }

  /**
   * Request OTP
   * Generates and stores OTP for passwordless login
   */
  static async requestOTP(email: string) {
    try {
      // Check if user exists
      const users = await query("SELECT id FROM users WHERE email = $1", [
        email,
      ]);

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
          code: "USER_NOT_FOUND",
        };
      }

      // Generate OTP
      const otp = OTPGenerator.generate();
      const expiresAt = OTPGenerator.getExpiryTime(5); // 5 minutes

      // Save OTP to database
      await query(
        `INSERT INTO otps (email, otp_code, expires_at, max_attempts, verified)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE SET
          otp_code = $2,
          expires_at = $3,
          attempts = 0,
          verified = false`,
        [email, otp, expiresAt, 5, false]
      );

      logger.info("OTP generated", { email });

      // In production: Send OTP via email/SMS
      // For now: return OTP for testing
      return {
        otp_sent: true,
        expires_in: 300, // 5 minutes in seconds
        // Remove this in production!
        otp: process.env.NODE_ENV === "development" ? otp : undefined,
      };
    } catch (error: any) {
      logger.error("OTP request failed", { error: error.message, email });
      throw error;
    }
  }

  /**
   * Verify OTP
   * Validates OTP and logs user in
   */
  static async verifyOTP(email: string, otpCode: string) {
    try {
      // Validate OTP format
      if (!OTPGenerator.isValidFormat(otpCode)) {
        throw {
          statusCode: 400,
          message: "Invalid OTP format",
          code: "INVALID_OTP_FORMAT",
        };
      }

      // Get OTP from database
      const otps = await query(
        `SELECT * FROM otps WHERE email = $1 AND verified = false`,
        [email]
      );

      if (otps.length === 0) {
        throw {
          statusCode: 404,
          message: "No active OTP found",
          code: "NO_OTP",
        };
      }

      const otp = otps[0];

      // Check if expired
      if (OTPGenerator.isExpired(new Date(otp.expires_at))) {
        throw {
          statusCode: 400,
          message: "OTP expired",
          code: "OTP_EXPIRED",
        };
      }

      // Check attempts
      if (otp.attempts >= otp.max_attempts) {
        throw {
          statusCode: 429,
          message: "Too many attempts. Please request a new OTP",
          code: "TOO_MANY_ATTEMPTS",
        };
      }

      // Verify OTP code
      if (otp.otp_code !== otpCode) {
        // Increment attempts
        await query("UPDATE otps SET attempts = attempts + 1 WHERE id = $1", [
          otp.id,
        ]);

        throw {
          statusCode: 400,
          message: "Invalid OTP",
          code: "INVALID_OTP",
        };
      }

      // Mark OTP as verified
      await query("UPDATE otps SET verified = true WHERE id = $1", [otp.id]);

      // Get user
      const users = await query(
        "SELECT id, email, first_name, last_name, role, kyc_status FROM users WHERE email = $1",
        [email]
      );

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
          code: "USER_NOT_FOUND",
        };
      }

      const user = users[0];

      // Generate JWT token
      const jwtSecret: string = process.env.JWT_SECRET || "dev-secret-key";
      const expiresIn = process.env.JWT_EXPIRY || "24h";
      const token = jwt.sign(
        {
          user_id: user.id,
          email: user.email,
          role: user.role,
        },
        jwtSecret,
        {
          expiresIn,
        } as any
      );

      logger.info("User logged in via OTP", { email });

      return {
        token,
        user: {
          user_id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          kyc_status: user.kyc_status,
        },
      };
    } catch (error: any) {
      logger.error("OTP verification failed", { error: error.message, email });
      throw error;
    }
  }

  /**
   * Update Profile
   */
  static async updateProfile(
    userId: string,
    updates: { firstName?: string; lastName?: string; phone?: string }
  ) {
    try {
      const fields: string[] = [];
      const values: any[] = [];
      let paramCount = 1;

      if (updates.firstName) {
        fields.push(`first_name = $${paramCount++}`);
        values.push(updates.firstName);
      }

      if (updates.lastName) {
        fields.push(`last_name = $${paramCount++}`);
        values.push(updates.lastName);
      }

      if (updates.phone) {
        fields.push(`phone = $${paramCount++}`);
        values.push(updates.phone);
      }

      if (fields.length === 0) {
        return await this.getUserById(userId);
      }

      fields.push(`updated_at = NOW()`);
      values.push(userId);

      const users = await query(
        `UPDATE users SET ${fields.join(", ")} WHERE id = $${paramCount} RETURNING id, email, first_name, last_name, phone, role, kyc_status`,
        values
      );

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
        };
      }

      logger.info("User profile updated", { user_id: userId });
      return users[0];
    } catch (error: any) {
      logger.error("Profile update failed", { error: error.message, userId });
      throw error;
    }
  }

  /**
   * Get KYC Status
   */
  static async getKYCStatus(userId: string) {
    try {
      const users = await query(
        "SELECT kyc_status, kyc_verified_at, kyc_document_url FROM users WHERE id = $1",
        [userId]
      );

      if (users.length === 0) {
        throw {
          statusCode: 404,
          message: "User not found",
        };
      }

      const user = users[0];

      return {
        kyc_status: user.kyc_status,
        kyc_verified_at: user.kyc_verified_at,
        document_url: user.kyc_document_url,
      };
    } catch (error: any) {
      logger.error("Get KYC status failed", { error: error.message, userId });
      throw error;
    }
  }
}
