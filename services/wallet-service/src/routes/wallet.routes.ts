/**
 * Wallet Routes
 *
 * All wallet-related endpoints
 */

import { Router, Request, Response, NextFunction } from "express";
import { Pool } from "pg";
import { WalletController } from "../controllers/wallet.controller";

/**
 * Authentication middleware
 * Verifies JWT token and extracts user info
 */
const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  // This will be provided by API Gateway
  // It checks for Authorization header and verifies JWT
  if (!req.user) {
    res.status(401).json({
      statusCode: 401,
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
    return;
  }
  next();
};

/**
 * Validation middleware for required fields
 */
const validateWalletCurrency = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const validCurrencies = ["NGN", "USD", "EUR", "GBP"];
  const currency = req.params.currency?.toUpperCase();

  if (currency && !validCurrencies.includes(currency)) {
    res.status(400).json({
      statusCode: 400,
      message: `Invalid currency. Must be one of: ${validCurrencies.join(", ")}`,
      code: "INVALID_CURRENCY",
    });
    return;
  }

  next();
};

/**
 * Export wallet routes
 *
 * @param pool Database connection pool
 * @returns Express Router with all wallet endpoints
 */
export function createWalletRoutes(pool: Pool): Router {
  const router = Router();
  const walletController = new WalletController(pool);

  // ===================================================
  // WALLET MANAGEMENT ENDPOINTS
  // ===================================================

  /**
   * POST /wallets
   * Create a new wallet
   *
   * Headers: Authorization: Bearer <token>
   * Body: { currency: 'NGN' | 'USD' | 'EUR' | 'GBP' }
   *
   * Example:
   * POST /wallets
   * Body: { "currency": "NGN" }
   * Response: { "statusCode": 201, "data": { "id": "abc...", "balance": 0 } }
   */
  router.post("/", authMiddleware, (req, res, next) => {
    walletController.createWallet(req, res, next);
  });

  /**
   * GET /wallets
   * Get all wallets for authenticated user
   *
   * Headers: Authorization: Bearer <token>
   *
   * Response: { "statusCode": 200, "data": { "count": 2, "wallets": [...] } }
   */
  router.get("/", authMiddleware, (req, res, next) => {
    walletController.getAllWallets(req, res, next);
  });

  /**
   * GET /wallets/:currency
   * Get balance for specific wallet
   *
   * Headers: Authorization: Bearer <token>
   * Params: currency (NGN, USD, EUR, GBP)
   *
   * Example:
   * GET /wallets/NGN
   * Response: {
   *   "statusCode": 200,
   *   "data": {
   *     "id": "abc...",
   *     "currency": "NGN",
   *     "balance": 50000.00,
   *     "locked_balance": 5000.00,
   *     "available_balance": 45000.00
   *   }
   * }
   */
  router.get(
    "/:currency",
    authMiddleware,
    validateWalletCurrency,
    (req, res, next) => {
      walletController.getWallet(req, res, next);
    },
  );

  // ===================================================
  // TRANSFER & CONVERSION ENDPOINTS
  // ===================================================

  /**
   * POST /wallets/transfer
   * Transfer money to another user
   *
   * Headers: Authorization: Bearer <token>
   * Body: {
   *   to_user_id: string (UUID),
   *   amount: number,
   *   currency: string,
   *   description?: string,
   *   reference_id?: string (for idempotency)
   * }
   *
   * Example:
   * POST /wallets/transfer
   * Body: {
   *   "to_user_id": "user-456",
   *   "amount": 5000,
   *   "currency": "NGN",
   *   "description": "Payment for goods",
   *   "reference_id": "ref_20250125_001"
   * }
   *
   * Response: {
   *   "statusCode": 201,
   *   "data": {
   *     "id": "txn_...",
   *     "status": "completed",
   *     "amount": 5000,
   *     "currency": "NGN",
   *     "from_user_id": "user-123",
   *     "to_user_id": "user-456",
   *     "sender_balance_after": 45000,
   *     "receiver_balance_after": 75000
   *   }
   * }
   */
  router.post("/transfer", authMiddleware, (req, res, next) => {
    walletController.transferMoney(req, res, next);
  });

  /**
   * POST /wallets/convert
   * Convert between currencies
   *
   * Headers: Authorization: Bearer <token>
   * Body: {
   *   from_currency: string,
   *   to_currency: string,
   *   amount: number
   * }
   *
   * Example:
   * POST /wallets/convert
   * Body: {
   *   "from_currency": "USD",
   *   "to_currency": "NGN",
   *   "amount": 100
   * }
   *
   * Response: {
   *   "statusCode": 201,
   *   "data": {
   *     "id": "txn_...",
   *     "from_currency": "USD",
   *     "to_currency": "NGN",
   *     "amount_from": 100,
   *     "amount_to": 123050,
   *     "exchange_rate": 1230.50
   *   }
   * }
   */
  router.post("/convert", authMiddleware, (req, res, next) => {
    walletController.convertCurrency(req, res, next);
  });

  // ===================================================
  // TRANSACTION HISTORY ENDPOINTS
  // ===================================================

  /**
   * GET /wallets/:currency/transactions
   * Get transaction history for a wallet
   *
   * Headers: Authorization: Bearer <token>
   * Params: currency (NGN, USD, EUR, GBP)
   * Query:
   *   - limit: number (default 20, max 100)
   *   - offset: number (default 0)
   *   - status: 'pending' | 'completed' | 'failed'
   *
   * Example:
   * GET /wallets/NGN/transactions?limit=10&offset=0&status=completed
   *
   * Response: {
   *   "statusCode": 200,
   *   "data": {
   *     "count": 10,
   *     "limit": 10,
   *     "offset": 0,
   *     "transactions": [...]
   *   }
   * }
   */
  router.get(
    "/:currency/transactions",
    authMiddleware,
    validateWalletCurrency,
    (req, res, next) => {
      walletController.getTransactionHistory(req, res, next);
    },
  );

  return router;
}
