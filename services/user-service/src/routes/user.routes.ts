import { Router, Request, Response, NextFunction } from "express";
import { UserController } from "../controllers/user.controller";

const router = Router();

/**
 * User Routes (Protected - require authentication)
 *
 * GET /profile - Get current user profile
 * PUT /profile - Update user profile
 * POST /kyc/verify - Initiate KYC verification
 * GET /kyc/status - Get KYC status
 */

// Get user profile
router.get("/profile", UserController.getProfile);

// Update profile
router.put("/profile", UserController.updateProfile);

// KYC Routes
router.post("/kyc/verify", UserController.verifyKYC);
router.get("/kyc/status", UserController.getKYCStatus);

export default router;
