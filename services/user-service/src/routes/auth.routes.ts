import { Router, Request, Response, NextFunction } from "express";
import { UserController } from "../controllers/user.controller";

const router = Router();

/**
 * Authentication Routes
 *
 * POST /auth/register - Register new user
 * POST /auth/login - Login user
 * POST /auth/request-otp - Request OTP for login
 * POST /auth/verify-otp - Verify OTP and login
 */

// Register user
router.post("/register", UserController.register);

// Login user
router.post("/login", UserController.login);

// Request OTP (alternative login method)
router.post("/request-otp", UserController.requestOTP);

// Verify OTP and get token
router.post("/verify-otp", UserController.verifyOTP);

export default router;
