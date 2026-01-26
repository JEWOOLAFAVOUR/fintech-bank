# Payment Service

**Port:** 3003

Payment service handles all payment processing, payment method management, webhook handling, and reconciliation with external payment providers (Stripe, Paystack, Flutterwave).

## Architecture

### Core Components

1. **Models** (`src/models/Payment.ts`)
   - Type definitions for payment operations
   - Interfaces for all payment-related data structures

2. **Database** (`src/database/connection.ts`)
   - PostgreSQL connection pooling
   - Connection management and error handling

3. **Services** (`src/services/payment.service.ts`)
   - Business logic for payment operations
   - Payment method management
   - Webhook processing
   - Payment history tracking

4. **Controllers** (`src/controllers/payment.controller.ts`)
   - HTTP request handlers
   - Input validation with Joi
   - Response formatting

5. **Routes** (`src/routes/payment.routes.ts`)
   - Protected payment endpoints
   - Public webhook endpoints

6. **Providers** (`src/providers/provider-factory.ts`)
   - Payment provider abstraction
   - Support for Stripe, Paystack, Flutterwave
   - Provider factory pattern for easy extensibility

7. **Middleware** (`src/middleware/auth.middleware.ts`)
   - JWT authentication
   - Request enrichment with user info

## Database Schema

### Tables

**payment_methods** - User's payment methods

```sql
- id (UUID, PK)
- user_id (FK)
- type (card, bank_account, mobile_money, wallet)
- provider (Stripe, Paystack, Flutterwave)
- encrypted_details (JSON, encrypted - NEVER store plaintext!)
- key_version (for encryption key rotation)
- external_id (provider's reference)
- is_verified (boolean)
- is_default (boolean)
- created_at, updated_at
```

**payments** - Immutable transaction records

```sql
- id (UUID, PK)
- user_id (FK)
- wallet_id (FK)
- currency (NGN, USD, EUR, GBP)
- amount (DECIMAL(15,2))
- payment_method_id (FK)
- provider (payment provider)
- external_transaction_id (provider's transaction ID)
- status (pending, processing, completed, failed, cancelled, refunded)
- reference_id (idempotency key)
- description
- error_code, error_message
- created_at, updated_at, completed_at
```

**webhook_events** - Provider webhooks for reconciliation

```sql
- id (UUID, PK)
- payment_id (FK)
- provider
- event_type
- external_id
- data (JSON)
- signature_verified (boolean)
- processed (boolean)
- processed_at
- created_at
```

**payment_logs** - Audit trail for compliance

```sql
- id (UUID, PK)
- payment_id (FK)
- level (info, warn, error, debug)
- message (description)
- metadata (JSON)
- created_at
```

### Indexes (11 Total)

- User payment methods lookup
- Payment status filtering
- Provider tracking
- External transaction ID (reconciliation)
- Reference ID (idempotency)
- Date-based queries
- Webhook status
- Webhook by payment

### Views

- `v_payment_summary` - User's payment statistics
- `v_payment_methods_by_user` - User's payment method counts

### Functions

- `get_default_payment_method()` - Retrieve user's default verified method
- `mark_payment_completed()` - Update payment status with provider transaction ID

## API Endpoints

### Payment Methods

#### Add Payment Method

```
POST /payments/methods
Authorization: Bearer <token>

Body:
{
  "type": "card",
  "provider": "Stripe",
  "encrypted_details": "...",
  "is_default": true
}

Response:
{
  "success": true,
  "payment_method": {
    "id": "...",
    "user_id": "...",
    "type": "card",
    "provider": "Stripe",
    "is_default": true,
    "is_verified": false,
    "created_at": "..."
  }
}
```

#### List Payment Methods

```
GET /payments/methods
Authorization: Bearer <token>

Response:
{
  "success": true,
  "payment_methods": [
    {
      "id": "...",
      "type": "card",
      "provider": "Stripe",
      "is_default": true,
      "is_verified": true,
      "created_at": "..."
    }
  ]
}
```

### Payment Processing

#### Initiate Payment

```
POST /payments/initiate
Authorization: Bearer <token>

Body:
{
  "amount": 10000,
  "currency": "NGN",
  "payment_method_id": "uuid",
  "description": "Purchase order #123",
  "reference_id": "order_123" (optional, for idempotency)
}

Response:
{
  "success": true,
  "payment": {
    "id": "payment_uuid",
    "status": "pending",
    "amount": 10000,
    "currency": "NGN",
    "authorization_url": "https://...",
    "provider": "Stripe"
  }
}
```

#### Get Payment Details

```
GET /payments/:id
Authorization: Bearer <token>

Response:
{
  "success": true,
  "payment": {
    "id": "...",
    "user_id": "...",
    "amount": 10000,
    "currency": "NGN",
    "status": "completed",
    "provider": "Stripe",
    "reference_id": "order_123",
    "description": "Purchase order",
    "created_at": "...",
    "completed_at": "..."
  },
  "logs": [
    {
      "level": "info",
      "message": "Payment initiated with provider",
      "created_at": "..."
    }
  ]
}
```

#### Get Payment History

```
GET /payments?status=completed&limit=20&offset=0
Authorization: Bearer <token>

Query Parameters:
- status: completed, pending, failed, etc. (optional)
- limit: Results per page (default: 20)
- offset: Pagination offset (default: 0)

Response:
{
  "success": true,
  "payments": [...],
  "count": 5
}
```

#### Refund Payment

```
POST /payments/:id/refund
Authorization: Bearer <token>

Body:
{
  "reason": "Changed mind"
}

Response:
{
  "success": true,
  "message": "Refund initiated",
  "refund_id": "...",
  "reason": "Changed mind"
}
```

### Webhooks (Public)

#### Handle Provider Webhook

```
POST /webhooks/:provider
X-Signature: <provider-signature>

Body: <provider-webhook-payload>

Response:
{
  "success": true,
  "message": "Webhook received"
}
```

Supported providers:

- `/webhooks/stripe`
- `/webhooks/paystack`
- `/webhooks/flutterwave`

## Payment Flow

### 1. Initiate Payment

```
User Service
    ↓
Payment Service (initiatePayment)
    ├─ Validate input (amount, currency)
    ├─ Check idempotency (reference_id)
    ├─ Get payment method details
    ├─ Verify payment method
    ├─ Get user's wallet
    ├─ Call provider API
    ├─ Create payment record (PENDING)
    ├─ Log payment initiation
    └─ Return authorization URL
    ↓
Provider (Stripe, Paystack, etc.)
    ↓
Payment Gateway (user completes payment)
```

### 2. Webhook Processing

```
Provider (e.g., Stripe)
    ↓ webhook event
Payment Service (handleWebhook)
    ├─ Verify webhook signature
    ├─ Find payment record
    ├─ Update payment status
    ├─ Log webhook event
    └─ Return 200 (acknowledgment)
```

### 3. Reconciliation

```
Daily Job
    ↓
Check pending payments
    ├─ Get unprocessed webhooks
    ├─ Match with pending payments
    ├─ Update payment status
    └─ Log results
```

## Security Features

### Data Protection

- Payment details encrypted before storage
- No plaintext PII in database
- Key versioning for encryption key rotation
- Immutable payment records

### Idempotency

- Reference ID prevents duplicate charges
- Same reference_id returns cached result
- Useful for retries and network failures

### Webhook Verification

- Provider signature validation
- Webhook event logging for audit trail
- Processed flag to prevent double-processing

### Authentication

- JWT token required for protected endpoints
- Webhook endpoints are public (provider authenticated)

## Environment Variables

```
# Server
PORT=3003

# Database
DB_USER=postgres
DB_PASSWORD=password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=payment_checkout

# JWT
JWT_SECRET=your-super-secret-jwt-key

# CORS
CORS_ORIGIN=http://localhost:3000

# Payment Providers
STRIPE_API_KEY=sk_test_...
PAYSTACK_API_KEY=sk_test_...
FLUTTERWAVE_API_KEY=FLWPUBK_TEST_...

# Encryption
ENCRYPTION_KEY=your-32-character-key
ENCRYPTION_IV=your-16-character-iv
```

## Running the Service

```bash
# Install dependencies
npm install

# Build
npm run build

# Start
npm start

# Development (with hot reload)
npm run dev

# Health check
curl http://localhost:3003/health
```

## Integration Points

### Depends On

- **PostgreSQL** - Transaction data storage
- **API Gateway** - Routing and JWT validation
- **User Service** - User information
- **Wallet Service** - User's wallet details

### Called By

- **API Gateway** - Route payment requests
- **Notification Service** - Payment notifications
- **Reporting Service** - Payment analytics

### External Services

- **Stripe** - Payment processing
- **Paystack** - Payment processing (Africa)
- **Flutterwave** - Payment processing (Africa)

## Error Handling

### HTTP Status Codes

- `200` - Successful payment operation
- `201` - Payment method created
- `400` - Invalid input or operation not allowed
- `401` - Authentication required
- `404` - Payment/method not found
- `500` - Server error

### Error Responses

```json
{
  "success": false,
  "error": "Descriptive error message"
}
```

## Future Enhancements

1. **Recurring Payments** - Subscription support
2. **Multi-currency** - Real-time exchange rates
3. **Advanced Reconciliation** - Automated matching
4. **Payment Analytics** - Dashboard and reporting
5. **Additional Providers** - Authorize.net, 2Checkout, etc.
6. **Advanced Fraud Detection** - ML-based risk scoring
7. **Real 3D Secure** - Full 3DS implementation

## Testing

Example test cases:

```bash
# Test health endpoint
curl http://localhost:3003/health

# Test initiate payment (requires valid JWT)
curl -X POST http://localhost:3003/payments/initiate \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 5000,
    "currency": "NGN",
    "payment_method_id": "uuid",
    "description": "Test payment"
  }'
```

## Monitoring

Key metrics to monitor:

- Payment success rate
- Average payment processing time
- Webhook processing latency
- Payment method verification rate
- Error rates by provider
- Database connection pool utilization

## Notes

- All amounts stored as DECIMAL(15,2) for precision
- Payment records are immutable (no updates to core data)
- Webhook events are logged for full audit trail
- Provider integration is modular and extensible
- Encryption key rotation supported via key_version
