# 💰 Wallet Service

Money management and fund transfer service for Fintech Bank.

## Overview

The Wallet Service handles:

- **Wallet Creation** - One wallet per user per currency (NGN, USD, EUR, GBP)
- **Money Transfers** - Safe transfer between users with race condition prevention
- **Currency Conversion** - Convert between supported currencies
- **Transaction History** - Immutable audit trail of all transactions

## Architecture

### Key Design Decisions

#### 1. **DECIMAL for Money (Not Float)**

```typescript
balance DECIMAL(15,2)  // ✅ Correct: 1000.50
// NOT:
balance FLOAT          // ❌ Wrong: 1000.500000001
```

**Why?** Floating point numbers have rounding errors:

```
0.1 + 0.2 = 0.30000001  // Not 0.3!
```

DECIMAL stores exact values with 2 decimal places.

#### 2. **Locked Balance Prevents Double-Spending**

```
User has $100 in account

Transfer 1: Send $80
  - locked_balance += 80
  - available_balance = 100 - 80 = $20 left

User tries to spend $30? NO! Can't, only $20 available

Transfer 1 completes:
  - balance -= 80
  - locked_balance -= 80
  - Final: $20 available
```

#### 3. **Transactions are Immutable**

Once created, transactions can never be deleted or edited.

**Why?**

- Compliance: "Prove this transaction happened"
- Fraud detection: Analyze patterns over time
- Dispute resolution: Customer claims "I didn't send this!"

#### 4. **Row Locking Prevents Race Conditions**

```sql
SELECT * FROM wallets WHERE id = ? FOR UPDATE
```

Two transfers at same time:

```
Thread 1: Read balance $100
Thread 2: Read balance $100
Thread 1: Send $50, leaves $50
Thread 2: Send $60, leaves $40  ← WRONG! Double-spending!
```

WITH locking:

```
Thread 1: LOCK row, read $100
Thread 2: Wait for lock...
Thread 1: Send $50, release lock
Thread 2: LOCK acquired, read $50
Thread 2: Can't send $60 (only $50 available)
```

#### 5. **Idempotency Key Prevents Duplicate Transactions**

```
User hits "Send" button
  Request 1: reference_id = "user_123_jan25_001"
  Request 2: reference_id = "user_123_jan25_001"  (duplicate click)

Server:
  Request 1: Creates transaction, returns ID
  Request 2: Sees same reference_id, returns same transaction
              (No duplicate charge!)
```

## API Endpoints

### Create Wallet

```bash
POST /wallets
Authorization: Bearer <token>
Content-Type: application/json

{
  "currency": "NGN"
}

Response (201):
{
  "statusCode": 201,
  "message": "Wallet created successfully",
  "data": {
    "id": "wallet-uuid",
    "user_id": "user-uuid",
    "currency": "NGN",
    "balance": 0.00,
    "locked_balance": 0.00,
    "available_balance": 0.00,
    "created_at": "2025-01-25T10:00:00Z"
  }
}
```

### Get All Wallets

```bash
GET /wallets
Authorization: Bearer <token>

Response (200):
{
  "statusCode": 200,
  "message": "Wallets retrieved successfully",
  "data": {
    "count": 3,
    "wallets": [
      {
        "id": "wallet-1",
        "currency": "NGN",
        "balance": 100000.00,
        "locked_balance": 5000.00,
        "available_balance": 95000.00
      },
      // ... more wallets
    ]
  }
}
```

### Get Specific Wallet

```bash
GET /wallets/NGN
Authorization: Bearer <token>

Response (200):
{
  "statusCode": 200,
  "data": {
    "id": "wallet-uuid",
    "currency": "NGN",
    "balance": 100000.00,
    "locked_balance": 5000.00,
    "available_balance": 95000.00,
    "created_at": "2025-01-25T10:00:00Z"
  }
}
```

### Transfer Money

```bash
POST /wallets/transfer
Authorization: Bearer <token>
Content-Type: application/json

{
  "to_user_id": "recipient-uuid",
  "amount": 5000.00,
  "currency": "NGN",
  "description": "Payment for goods",
  "reference_id": "ref_20250125_001"  // Optional: for idempotency
}

Response (201):
{
  "statusCode": 201,
  "message": "Transfer completed successfully",
  "data": {
    "transaction_id": "txn-uuid",
    "status": "completed",
    "from_user_id": "sender-uuid",
    "to_user_id": "recipient-uuid",
    "amount": 5000.00,
    "currency": "NGN",
    "from_wallet_state": {
      "balance": 95000.00,
      "locked_balance": 0.00,
      "available_balance": 95000.00
    },
    "to_wallet_state": {
      "balance": 150000.00,
      "available_balance": 150000.00
    },
    "timestamp": "2025-01-25T10:05:00Z"
  }
}
```

### Convert Currency

```bash
POST /wallets/convert
Authorization: Bearer <token>
Content-Type: application/json

{
  "from_currency": "USD",
  "to_currency": "NGN",
  "amount": 100.00
}

Response (201):
{
  "statusCode": 201,
  "message": "Currency conversion completed",
  "data": {
    "transaction_id": "txn-uuid",
    "from_currency": "USD",
    "to_currency": "NGN",
    "amount_from": 100.00,
    "amount_to": 123050.00,
    "exchange_rate": 1230.50,
    "timestamp": "2025-01-25T10:10:00Z"
  }
}
```

### Get Transaction History

```bash
GET /wallets/NGN/transactions?limit=10&offset=0&status=completed
Authorization: Bearer <token>

Response (200):
{
  "statusCode": 200,
  "data": {
    "count": 10,
    "limit": 10,
    "offset": 0,
    "transactions": [
      {
        "id": "txn-uuid",
        "wallet_id": "wallet-uuid",
        "transaction_type": "transfer",
        "amount": 5000.00,
        "balance_after": 95000.00,
        "status": "completed",
        "from_user_id": "sender-uuid",
        "to_user_id": "recipient-uuid",
        "created_at": "2025-01-25T10:05:00Z"
      }
      // ... more transactions
    ]
  }
}
```

## Database Schema

### Wallets Table

```sql
CREATE TABLE wallets (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  currency VARCHAR(3) NOT NULL,      -- NGN, USD, EUR, GBP
  balance DECIMAL(15,2) NOT NULL,     -- Total money
  locked_balance DECIMAL(15,2),       -- Money reserved for pending transfers
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL,

  UNIQUE(user_id, currency)            -- One wallet per user per currency
);
```

### Transactions Table

```sql
CREATE TABLE transactions (
  id UUID PRIMARY KEY,
  wallet_id UUID NOT NULL,
  transaction_type VARCHAR(20),       -- transfer, deposit, withdrawal, conversion
  amount DECIMAL(15,2) NOT NULL,      -- Money moved
  balance_after DECIMAL(15,2),        -- Balance after this transaction
  status VARCHAR(20) NOT NULL,        -- pending, completed, failed, reversed
  from_user_id UUID,                  -- Sender
  to_user_id UUID,                    -- Receiver
  reference_id VARCHAR(100) UNIQUE,   -- Idempotency key
  description TEXT,
  metadata JSONB,                     -- Extra data (JSON)
  created_at TIMESTAMP NOT NULL
);
```

## Transfer Flow Explained

### Step-by-Step: Sending ₦5,000

```
1. Validation
   ├─ Check sender ≠ receiver
   ├─ Check amount > 0
   ├─ Check transaction limits (min/max)
   └─ Check reference_id is unique (idempotency)

2. Get Sender's Wallet (with row lock)
   ├─ Lock prevents other transfers using same money
   ├─ Read balance: ₦100,000
   ├─ Read locked_balance: ₦0
   └─ Available: ₦100,000 - ₦0 = ₦100,000 ✅

3. Check Sender Has Enough
   └─ ₦100,000 >= ₦5,000? YES ✅

4. Get Receiver's Wallet (with row lock)
   └─ Verify wallet exists

5. Lock Sender's Money (RESERVE it)
   ├─ UPDATE wallets SET locked_balance = 0 + 5000
   ├─ Now sender's locked_balance = ₦5,000
   └─ available_balance = ₦100,000 - ₦5,000 = ₦95,000

6. Create Transaction Record (PENDING)
   └─ Record: "Transfer of ₦5,000 to user-123 - PENDING"

7. Deduct from Sender
   ├─ UPDATE wallets SET balance = 100000 - 5000
   └─ Sender: balance = ₦95,000

8. Add to Receiver
   ├─ UPDATE wallets SET balance = current + 5000
   └─ Receiver: balance = ₦150,000

9. Mark Complete
   └─ UPDATE transactions SET status = 'completed'

10. COMMIT (Save everything or nothing)
    └─ Either all changes happen, or NONE happen
```

## Safety Mechanisms

### 1. ACID Transactions

```typescript
// ALL-OR-NOTHING
BEGIN TRANSACTION
  Lock sender wallet
  Reduce sender balance
  Increase receiver balance
  Update transaction status
COMMIT  // All done
// OR
ROLLBACK  // If anything fails, undo everything
```

### 2. Decimal Precision

```
100.50 (stored as integer 10050)
1000.999 (stored as integer 100099)
Result: No floating point errors!
```

### 3. Row Locking

```sql
SELECT * FROM wallets ... FOR UPDATE
-- Prevents concurrent modifications
```

### 4. Immutable Transactions

- Never delete/update completed transactions
- Audit trail is permanent

### 5. Idempotency Keys

- Same request twice = same result
- Prevents accidental double-charges

## Running Locally

### 1. Install Dependencies

```bash
cd services/wallet-service
npm install
```

### 2. Set Up Environment

```bash
cp .env.example .env
# Edit .env with your database credentials
```

### 3. Start Service

```bash
npm run dev
```

Service starts on `http://localhost:3002`

### 4. Test Endpoints

```bash
# Create wallet
curl -X POST http://localhost:3002/wallets \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"currency":"NGN"}'

# Get all wallets
curl -X GET http://localhost:3002/wallets \
  -H "Authorization: Bearer <token>"
```

## Testing

### Unit Tests (Soon)

```bash
npm test
```

### Integration Tests (Soon)

Test full workflows with multiple users

### Load Tests (Soon)

Test concurrent transfers to ensure safety

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                   API GATEWAY (3000)                    │
│            ↓                                              │
│         Routes requests to Wallet Service                │
│         Validates JWT tokens                             │
└─────────────┬───────────────────────────────────────────┘
              │ HTTP requests
              ↓
┌─────────────────────────────────────────────────────────┐
│           WALLET SERVICE (3002)                         │
├─────────────────────────────────────────────────────────┤
│  Controllers (HTTP request handlers)                     │
│    ├─ createWallet()                                     │
│    ├─ transferMoney()                                    │
│    ├─ convertCurrency()                                  │
│    └─ getTransactionHistory()                            │
├─────────────────────────────────────────────────────────┤
│  Services (Business logic)                               │
│    ├─ Validate inputs                                    │
│    ├─ Execute database transactions                      │
│    ├─ Handle errors gracefully                           │
│    └─ Return results                                     │
├─────────────────────────────────────────────────────────┤
│  Database Layer (PostgreSQL)                             │
│    ├─ Wallets table (balance, locked_balance)            │
│    ├─ Transactions table (immutable audit trail)         │
│    ├─ Row locking (prevents race conditions)             │
│    └─ ACID transactions (all-or-nothing)                 │
└─────────────────────────────────────────────────────────┘
         ↓
    PostgreSQL 15
    ├─ wallets table
    ├─ transactions table
    ├─ Indexes (fast queries)
    └─ Functions (reusable logic)
```

## Error Handling

All errors return consistent JSON:

```json
{
  "statusCode": 400,
  "message": "Error description",
  "code": "ERROR_CODE"
}
```

### Common Errors

| Code                 | Meaning                    | Fix                    |
| -------------------- | -------------------------- | ---------------------- |
| VALIDATION_ERROR     | Invalid input              | Check request format   |
| WALLET_NOT_FOUND     | Wallet doesn't exist       | Create wallet first    |
| INSUFFICIENT_BALANCE | Not enough money           | Add funds first        |
| TRANSFER_FAILED      | Transfer failed            | Check receiver exists  |
| CONVERSION_FAILED    | Currency conversion failed | Check currencies valid |
| UNAUTHORIZED         | No valid token             | Include Bearer token   |

## Performance Considerations

### Indexes (Fast Queries)

```sql
-- Find all wallets for a user
CREATE INDEX idx_wallets_user_id ON wallets(user_id);

-- Find user's wallet in specific currency
CREATE INDEX idx_wallets_user_currency ON wallets(user_id, currency);

-- Find transaction history
CREATE INDEX idx_transactions_wallet_id ON transactions(wallet_id);
```

### Connection Pooling

```typescript
const pool = new Pool({ max: 10 }); // Reuse connections
// Not: new connection per query  (slow!)
```

### Prepared Statements

```typescript
pool.query("SELECT * FROM wallets WHERE id = $1", [id]);
// Prevents SQL injection
// Reuses query plans (faster)
```

## Future Enhancements

- [ ] Recurring transfers (automatic salary, rent)
- [ ] Transfer limits per day/month
- [ ] Multi-signature transfers (security)
- [ ] Wallet freezing (for disputes)
- [ ] Interest calculation
- [ ] Investment features
- [ ] Savings goals
- [ ] API rate limiting

## Security Checklist

- ✅ JWT token validation
- ✅ HTTPS in production (Helmet headers)
- ✅ SQL injection prevention (parameterized queries)
- ✅ Race condition prevention (row locking)
- ✅ Decimal precision (no money loss)
- ✅ Immutable audit trail
- ✅ Idempotency keys
- ✅ Error masking (no sensitive info leaked)

## References

- [PostgreSQL DECIMAL Type](https://www.postgresql.org/docs/current/datatype-numeric.html)
- [Transactions and Locking](https://www.postgresql.org/docs/current/tutorial-transactions.html)
- [Microservices Patterns](https://microservices.io/patterns/index.html)
- [API Best Practices](https://restfulapi.net/)
