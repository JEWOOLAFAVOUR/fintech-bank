# 💰 Wallet Service - Architecture Design & Plan

**Date**: January 25, 2026  
**Status**: Planning Phase  
**Target**: Week 3-4 Implementation

---

## 📚 Part 1: Deep Understanding - System Architecture

### What Problem Does Wallet Service Solve?

**Scenario:**

```
User John opens your fintech app
  ↓
Wants to send money to User Jane
  ↓
System needs to:
  1. Store John's money (wallet balance)
  2. Track all his transactions
  3. Support multiple currencies (NGN, USD, EUR)
  4. Prevent double-spending (can't send $100 twice with $50)
  5. Maintain ledger for audit (regulatory compliance)
```

**Real-world analogy:**

```
Your Bank Account:
├── Balance: $1,000 (your money)
├── Locked: $500 (pending payment)
├── Available: $500 (what you can spend)
├── History: Every transaction recorded
└── Currencies: Can hold USD, EUR, GBP separately
```

---

## 🏗️ Architecture Design

### **Data Model**

```
User (1 user → many wallets)
  ↓
Wallets (1 wallet per currency)
  ├─ wallet_id: UUID
  ├─ user_id: UUID (FK to users table)
  ├─ currency: 'NGN' | 'USD' | 'EUR' | 'GBP'
  ├─ balance: 1500.00 (actual balance)
  ├─ locked_balance: 500.00 (reserved for pending transactions)
  ├─ available_balance: 1000.00 (balance - locked_balance)
  └─ created_at: timestamp

Transactions (Many per wallet)
  ├─ transaction_id: UUID
  ├─ wallet_id: UUID (FK to wallets)
  ├─ type: 'credit' | 'debit'
  ├─ amount: 100.00
  ├─ status: 'pending' | 'completed' | 'failed'
  ├─ from_user: UUID (who sent it)
  ├─ to_user: UUID (who received it)
  ├─ reference: 'PAY_001' (unique reference)
  ├─ description: 'Payment for services'
  └─ created_at: timestamp
```

### **Why This Design?**

**1. Locked Balance (Prevents Double-Spending)**

```
Example: John has $1,000

Scenario 1 (WITHOUT locked_balance):
  Transaction 1: Send $800 to Jane (in progress)
  Transaction 2: Send $800 to Bob (in progress)
  ↓ PROBLEM: Both transactions think balance is $1,000!
  ↓ Both succeed = John only had $1,000 but sent $1,600!
  ↓ FRAUD VULNERABILITY

Scenario 2 (WITH locked_balance):
  Transaction 1: Lock $800 (balance: $1,000, locked: $800, available: $200)
  Transaction 2: Check available ($200 < $800) → REJECT
  ↓ SAFE: Only lock what you can spend
```

**2. Transactions Table (Audit Trail)**

```
Every transaction is immutable (can't be changed, only logged)
  ↓ Regulatory compliance (fintech must prove every transaction)
  ↓ Dispute resolution (customer claims they didn't send $X → prove it)
  ↓ Fraud detection (pattern analysis on all transactions)
```

**3. Multiple Currencies**

```
User John has:
  ├─ NGN Wallet: 500,000 NGN
  ├─ USD Wallet: 1,000 USD
  └─ EUR Wallet: 500 EUR

This way:
  ✅ No currency conversion complexity in core logic
  ✅ Each wallet is independent
  ✅ Easy to add more currencies later
  ✅ Clear separation of funds
```

---

## 🔄 Business Logic Flows

### **Flow 1: Create Wallet**

```
User registers or requests wallet in specific currency
  ↓
Check: Does wallet already exist for this user + currency?
  ↓ YES → Return existing wallet
  ↓ NO → Create new wallet with balance = 0
  ↓
Publish event: 'wallet.created' (for other services to listen)
```

**Why check if exists?**

- Prevent duplicate wallets
- Idempotent (same request twice = same result)

---

### **Flow 2: Send Money (The Complex One!)**

```
User John sends $100 to User Jane

Step 1: VALIDATE
  ├─ Check John has $100 available (balance - locked >= $100)
  ├─ Check Jane exists
  ├─ Check Jane has USD wallet
  └─ Check amount is > 0 and <= max_transaction_limit

Step 2: LOCK FUNDS (prevent double-spending)
  ├─ Lock $100 in John's wallet (available goes down)
  ├─ Create transaction record (status: 'pending')
  └─ Return transaction_id

Step 3: PROCESS TRANSFER
  ├─ Debit John's wallet: balance -= $100, locked -= $100
  ├─ Credit Jane's wallet: balance += $100
  └─ Update transaction: status: 'completed'

Step 4: PUBLISH EVENT
  ├─ Event: 'money.transferred'
  ├─ Data: {from_user, to_user, amount, transaction_id}
  └─ Other services listen: Notification Service sends SMS, etc

Step 5: RETURN RESULT
  ├─ Transaction successful
  ├─ John's new balance
  └─ Timestamp
```

**Why this complexity?**

```
Atomic Operations = All or nothing
  ↓
If system crashes between step 2-3:
  ✅ Funds are locked (no double-spend)
  ✅ Transaction logged (audit trail)
  ✅ Can retry from pending status
```

---

### **Flow 3: Currency Conversion**

```
User John wants to convert $100 USD → NGN

Step 1: GET EXCHANGE RATE
  ├─ Call external API (Open Exchange Rates, etc)
  ├─ Get: 1 USD = 1,230.50 NGN
  └─ Amount after conversion: 123,050 NGN

Step 2: VALIDATE
  ├─ Check John has USD wallet with $100
  ├─ Check John has NGN wallet (or create it)
  ├─ Lock funds

Step 3: EXECUTE
  ├─ Debit John's USD wallet: -$100
  ├─ Credit John's NGN wallet: +123,050 NGN
  ├─ Create internal transfer transaction
  └─ Log conversion rate used

Step 4: RETURN
  ├─ Conversion successful
  ├─ New balances (USD and NGN)
  └─ Exchange rate applied
```

**Why this design?**

```
- Always get fresh exchange rate (not stale)
- Conversion is an internal transfer (no external parties)
- Can track all conversions for reporting
- User sees exact rate applied
```

---

## 🔐 Safety Mechanisms

### **1. Race Condition Prevention (Concurrent Requests)**

```
Problem: Two simultaneous transfer requests from same account

Without locks:
  Request 1: Read balance ($1,000) → Lock $800 → Update
  Request 2: Read balance ($1,000) → Lock $800 → Update
  ↓ RACE CONDITION: Both think they can send $800!

With Database Row Lock:
  Request 1: LOCK wallet row → Read → Update → UNLOCK
  Request 2: WAIT for lock → Then reads updated balance
  ↓ SAFE: Sequential execution
```

**Implementation:**

```sql
SELECT * FROM wallets WHERE id = $1 FOR UPDATE;
-- This locks the row until transaction commits
```

### **2. Transaction Idempotency**

```
Problem: Network timeout after transfer succeeds

User: "Did my transfer go through?" (clicks resend)
System: "Transfer in progress..." (user thinks it failed)

Solution: Idempotency Key
  ├─ Client sends: unique_reference_id with transfer request
  ├─ Server: Check if this reference_id already processed
  ├─ YES → Return same result (don't process again)
  ├─ NO → Process transfer
  ↓
No matter how many times user resends, same result ✅
```

### **3. Decimal Precision**

```
Problem: Floating point arithmetic errors

1.1 + 2.2 = 3.3000000000000003 (in computer binary)

Solution: Use DECIMAL type (not FLOAT)
  ├─ DECIMAL(15,2) = up to 15 digits, 2 after decimal
  ├─ Example: 123456789012.34 (max value)
  ├─ Always exact: 1.1 + 2.2 = 3.30 ✓
```

---

## 📊 Database Schema (Detailed)

```sql
-- Wallets Table
CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  currency VARCHAR(3) NOT NULL CHECK (currency IN ('NGN', 'USD', 'EUR', 'GBP')),
  balance DECIMAL(15,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  locked_balance DECIMAL(15,2) NOT NULL DEFAULT 0 CHECK (locked_balance >= 0),

  -- Metadata
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),

  -- One wallet per user per currency
  UNIQUE(user_id, currency),

  -- Indexes for performance
  INDEX idx_user_id (user_id),
  INDEX idx_currency (currency),
  INDEX idx_user_currency (user_id, currency)
);

-- Transactions Table (immutable audit log)
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES wallets(id),
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('transfer', 'deposit', 'withdrawal', 'conversion')),
  amount DECIMAL(15,2) NOT NULL CHECK (amount > 0),
  balance_after DECIMAL(15,2) NOT NULL CHECK (balance_after >= 0),
  status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'reversed')),

  -- For transfers
  from_user_id UUID,
  to_user_id UUID,
  reference_id VARCHAR(50) UNIQUE,

  -- Metadata
  description TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT NOW(),

  -- Indexes
  INDEX idx_wallet_id (wallet_id),
  INDEX idx_user_id (from_user_id),
  INDEX idx_status (status),
  INDEX idx_created_at (created_at DESC),
  INDEX idx_reference (reference_id)
);
```

---

## 🎯 API Endpoints Design

### **Core Endpoints**

```
1. CREATE WALLET
   POST /wallets
   Body: { currency: "USD" }
   Response: { wallet_id, user_id, currency, balance }

2. GET WALLETS (all currencies)
   GET /wallets
   Response: [ { wallet_id, currency, balance, locked_balance, available }, ... ]

3. GET SPECIFIC WALLET
   GET /wallets/:currency
   Response: { wallet_id, currency, balance, locked_balance, available }

4. TRANSFER MONEY
   POST /wallets/transfer
   Body: { to_user_id, amount, currency, description }
   Response: { transaction_id, status, from_balance, to_balance }

5. CONVERT CURRENCY
   POST /wallets/convert
   Body: { from_currency, to_currency, amount }
   Response: { transaction_id, amount_from, amount_to, rate_used }

6. GET TRANSACTION HISTORY
   GET /transactions?currency=USD&limit=20&offset=0
   Response: [ { transaction_id, type, amount, status, created_at }, ... ]

7. GET TRANSACTION DETAILS
   GET /transactions/:transaction_id
   Response: { transaction_id, wallet_id, amount, status, from_user, to_user, ... }
```

---

## 🔗 Integration Points

### **With Other Services**

```
User Service ← → Wallet Service
  ├─ When user registers: Create default wallets (NGN, USD)
  ├─ When user deletes: Mark wallets as archived
  └─ Get user info for transaction history

Wallet Service → Notification Service
  ├─ Event: 'transfer.completed'
  ├─ Notification: "You received $100 from John"

Wallet Service → Audit Service
  ├─ Every transaction logged
  ├─ Immutable record for compliance

Wallet Service → Payment Service (Week 5-6)
  ├─ Payment Service uses Wallet to send money
  └─ "Payment processed → Debit wallet"

Wallet Service → Settlement Service (Week 10-11)
  ├─ Calculate daily balances
  ├─ Generate settlement reports
```

---

## 📈 Testing Strategy

```
Unit Tests:
  ✅ Balance calculations (available_balance = balance - locked)
  ✅ Validation (amount > 0, currency valid, etc)
  ✅ OTP generation

Integration Tests:
  ✅ Create wallet + verify in DB
  ✅ Transfer money: debit source, credit destination
  ✅ Concurrent transfers (race condition testing)
  ✅ Rollback on failure

Load Tests (Future):
  ✅ 1000 concurrent transfers
  ✅ Database query performance
```

---

## 🚀 Implementation Order (Why This Sequence?)

**Why Phase by Phase?**

```
Phase 1: Models & Database (Foundation)
  → Can't build without knowing data structure

Phase 2: Basic CRUD (Create, Read, Update)
  → GET wallets, POST wallets (simple operations)
  → Test basic flows first

Phase 3: Transfer Logic (Complex)
  → Most complex: locking, transactions, updates
  → Build on foundation from Phase 2

Phase 4: Conversions (Extension)
  → Requires external API integration
  → Build after core is solid

Phase 5: Testing & Optimization
  → Load test, find bugs
  → Optimize queries with indexes
```

---

## 💡 Key Concepts to Remember

```
1. IDEMPOTENCY: Same request twice = same result (no duplicates)
2. ATOMICITY: All or nothing (transfer succeeds or fails completely)
3. LOCKED_BALANCE: Reserve money to prevent double-spending
4. DECIMAL NOT FLOAT: Prevent rounding errors with money
5. AUDIT TRAIL: Every transaction logged immutably
6. ROW LOCKING: Prevent race conditions in DB
```

---

## ✅ Success Criteria (Week 3-4)

```
By end of Week 3-4, Wallet Service should:
  ✅ Create wallets for users
  ✅ Query balances
  ✅ Transfer money between users
  ✅ Handle concurrent transfers safely
  ✅ Support multiple currencies
  ✅ Log all transactions
  ✅ All endpoints working in Postman
  ✅ Error handling for edge cases
```

---

## 📖 References (To Learn More)

- PostgreSQL Row-Level Locks: https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE
- Decimal Precision in Databases: https://en.wikipedia.org/wiki/Decimal128_floating-point_format
- Idempotency in APIs: https://en.wikipedia.org/wiki/Idempotence
- ACID Properties: https://en.wikipedia.org/wiki/ACID
