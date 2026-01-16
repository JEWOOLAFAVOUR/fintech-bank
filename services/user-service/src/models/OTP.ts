/**
 * OTP Model
 * Defines OTP interface and validation logic
 */

export interface IOTP {
  id: string;
  email: string;
  otp_code: string;
  expires_at: Date;
  attempts: number;
  max_attempts: number;
  verified: boolean;
  created_at: Date;
}

export interface IOTPGeneration {
  email: string;
  otp: string;
  expiresAt: Date;
  expiresIn: number; // seconds
}

export class OTPGenerator {
  /**
   * Generate a 6-digit OTP
   */
  static generate(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Get OTP expiry time (5 minutes from now)
   */
  static getExpiryTime(minutesFromNow: number = 5): Date {
    return new Date(Date.now() + minutesFromNow * 60 * 1000);
  }

  /**
   * Check if OTP is expired
   */
  static isExpired(expiresAt: Date): boolean {
    return new Date() > expiresAt;
  }

  /**
   * Validate OTP length
   */
  static isValidFormat(otp: string): boolean {
    return /^\d{6}$/.test(otp);
  }
}
