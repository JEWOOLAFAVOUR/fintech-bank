/**
 * User Model
 * Defines the User interface for type safety
 */

export interface IUser {
  id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone?: string;
  kyc_status: "pending" | "approved" | "rejected";
  kyc_verified_at?: Date;
  kyc_document_id?: string;
  kyc_document_url?: string;
  account_status: "active" | "suspended" | "deleted";
  role: "consumer" | "business" | "admin";
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date;
  last_login_at?: Date;
  metadata?: Record<string, any>;
}

export interface IUserRegistration {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
}

export interface IUserLogin {
  email: string;
  password: string;
}

export interface IUserResponse {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  role: string;
  kyc_status: string;
  account_status: string;
  created_at?: Date;
}

export interface ILoginResponse {
  token: string;
  user: IUserResponse;
}

export interface IOTPRequest {
  email: string;
}

export interface IOTPVerification {
  email: string;
  otp: string;
}

export interface IOTPResponse {
  success: boolean;
  message: string;
  token?: string;
  user?: IUserResponse;
}

export interface IKYCVerification {
  user_id: string;
  documentUrl: string;
  documentId: string;
}
