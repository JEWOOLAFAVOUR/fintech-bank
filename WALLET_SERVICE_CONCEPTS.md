# 💡 Wallet Service - Core Concepts Explained Simply

## 1. The Money Problem

**Without Proper Handling:**

```
User has: $100

Situation: User clicks "Send $80" button and immediately tries to spend $30
          (Network is slow, button click gets sent twice)

What COULD happen (WRONG):
  Request 1: Send $80
    - Read: Balance = $100 ✓
    - Send $80
    - Balance = $20

  Request 2: Send $80 (duplicate)
    - Read: Balance = $100 (database still had old value!)
    - Send $80
    - Balance = $20

Result: ₦ $160 sent from $100 account! (DISASTER!)
```

## 2. How We Prevent It

### Solution 1: Locked Balance

```
Wallet:
  balance = $100
  locked_balance = $0
  available = $100 - $0 = $100

Send $80:
  Step 1: Lock it
    locked_balance = $80
    available = $100 - $80 = $20 (only this can be spent!)

  Step 2: Process (takes 30 seconds)
    [transaction processing...]

  Step 3: Complete
    balance = $20
    locked_balance = $0
    available = $20

User tries to send $30 in middle?
  "You only have $20 available!" ❌
```

### Solution 2: Row Locking

```
Database level protection:

Thread 1: SELECT * FROM wallets WHERE id=123 FOR UPDATE
          ↓ LOCKS THE ROW
          Only Thread 1 can access this row

Thread 2: SELECT * FROM wallets WHERE id=123 FOR UPDATE
          ↓ WAITS...
          Can't access row, Thread 1 has lock

Thread 1: Release lock after transfer complete
          ↓ RELEASES THE LOCK

Thread 2: NOW can access row
          ↓ Continues with updated balance
```

### Solution 3: ACID Transactions

```
BEGIN TRANSACTION
  Update sender wallet
  Update receiver wallet
  Create transaction record
  Update statuses
COMMIT  ← ALL SUCCEED OR...
ROLLBACK ← ALL FAIL

No partial updates! Either complete or nothing happened.
```

## 3. Why DECIMAL Not FLOAT

### The Problem

```javascript
// Floating point (WRONG for money!)
0.1 + 0.2 = 0.30000000000000004  // WAT?!

// This can lose money:
Account: 100.5
Send: 0.1
Send: 0.2
Send: 0.2
Result: 100.09999999999998  // LOST MONEY!
```

### The Solution

```sql
-- Store as: DECIMAL(15,2)
-- Means: 15 digits total, 2 after decimal
-- Examples:
  99999999999.99  (max value)
  100.50          (exact!)
  0.01            (exact!)

-- Stored internally as integer: 10050 (for 100.50)
-- Retrieved as: 100.50
-- No floating point errors!
```

## 4. Transfer Safety Checklist

Every transfer must:

- ✅ Validate sender & receiver exist
- ✅ Validate amount is positive
- ✅ Validate amount within limits (min/max)
- ✅ Check sender has enough balance
- ✅ Lock both wallets (prevent concurrent changes)
- ✅ Start database transaction (all-or-nothing)
- ✅ Reserve money in sender (locked_balance)
- ✅ Deduct from sender (balance)
- ✅ Add to receiver (balance)
- ✅ Mark transaction complete
- ✅ Commit database transaction
- ✅ Handle errors (rollback everything)

## 5. Idempotency (Duplicate Protection)

### Problem

```
Request 1: "Send ₦5,000" → reference_id: "ref_001"
  Server processes, sends ₦5,000 ✓
  Response sent back: "Success!"

  BUT network hiccup! Response lost.

User retries:
Request 2: "Send ₦5,000" → reference_id: "ref_001"
  Server sees same reference_id
  "Oh wait, I already processed this!"
  Returns same result without double-charging ✓
```

### How It Works

```sql
INSERT INTO transactions (reference_id, ...)
  WHERE reference_id = 'ref_001'

If reference_id already exists:
  ❌ Constraint fails
  "This transaction already happened!"
  Return previous result (no duplicate charge)

If reference_id is new:
  ✅ Inserted successfully
  Process transfer
```

## 6. Transaction Immutability

### Why Never Delete Transactions?

```
Scenario: Transaction created, money transferred

Question: Can user say "Delete this transaction, I didn't do it"?

Answer: NO!
  ❌ Can't delete
  ✅ Can create REVERSE transaction if dispute

Why?
  1. Regulatory: "Prove every transaction happened"
  2. Fraud detection: Can analyze patterns over time
  3. Disputes: When user claims "I didn't send this!"
     → Show immutable record + IP address + timestamp
     → Proof in court

  If transactions could be deleted:
    - Criminals could hide evidence
    - No audit trail
    - Can't prove anything happened
```

## 7. The Flow Visualized

### Creating a Transfer

```
         User Sends ₦5,000
                ↓
    ┌───────────────────────┐
    │   VALIDATE REQUEST    │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  LOCK BOTH WALLETS    │
    │ (prevent concurrent   │
    │  modifications)       │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  BEGIN TRANSACTION    │
    │ (All-or-nothing)      │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │ CHECK BALANCE ENOUGH  │
    │ Sender: ₦100,000      │
    │ Needed: ₦5,000 ✓      │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  RESERVE MONEY        │
    │ locked_balance += ₦5k │
    │ available = 95k       │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │ CREATE TRANSACTION    │
    │ Status: PENDING       │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  DEDUCT FROM SENDER   │
    │ Sender: ₦100,000 - ₦5k│
    │       = ₦95,000       │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │   ADD TO RECEIVER     │
    │ Receiver: + ₦5,000    │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  UPDATE TRANSACTION   │
    │ Status: COMPLETED     │
    └───────────┬───────────┘
                ↓
    ┌───────────────────────┐
    │  COMMIT TRANSACTION   │
    │ All changes permanent │
    │ Release locks         │
    └───────────┬───────────┘
                ↓
            ✅ SUCCESS!
        Money transferred
        Audit trail created
        Both wallets updated
```

## 8. Race Condition Example

### WITHOUT Locking (WRONG)

```
Time  Thread 1               Thread 2
────  ────────────────────   ────────────────────
1:00  Get balance: ₦100,000  Get balance: ₦100,000
1:01  Send ₦80,000
1:02  Balance: ₦20,000                Send ₦80,000
1:03                          Balance: ₦20,000
1:04  Commit                  Commit

Result: ₦160,000 sent from ₦100,000!!! 🔥
```

### WITH Locking (CORRECT)

```
Time  Thread 1               Thread 2
────  ────────────────────   ────────────────────
1:00  LOCK wallet
1:01  Get balance: ₦100,000  WAIT FOR LOCK...
1:02  Send ₦80,000
1:03  Balance: ₦20,000
1:04  UNLOCK wallet          LOCK ACQUIRED
1:05                          Get balance: ₦20,000
1:06                          Check: ₦80,000 > ₦20,000 ❌
1:07                          REJECT transfer
                              "Insufficient balance!"

Result: Only valid transfer executes! ✅
```

## 9. Database Schema Explained

### Wallets Table

```sql
┌─────────────────────────────────┐
│        WALLET                   │
├─────────────────────────────────┤
│ id          → UUID              │
│ user_id     → Who owns it       │
│ currency    → NGN/USD/EUR/GBP   │
│ balance     → Total money       │
│ locked      → Reserved money    │
│ available   → balance - locked  │
│ created_at  → When created      │
└─────────────────────────────────┘

Key Constraint:
  UNIQUE(user_id, currency)
  → One wallet per user per currency
  → Can't have 2 NGN wallets
```

### Transactions Table

```sql
┌──────────────────────────────────────┐
│        TRANSACTION                   │
├──────────────────────────────────────┤
│ id              → Unique identifier  │
│ wallet_id       → Which wallet       │
│ type            → transfer/etc       │
│ amount          → ₦5,000             │
│ balance_after   → Balance after      │
│ status          → pending/completed  │
│ from_user_id    → Sender             │
│ to_user_id      → Receiver           │
│ reference_id    → Idempotency key    │
│ description     → "Rent payment"     │
│ metadata        → Extra data (JSON)  │
│ created_at      → When happened      │
└──────────────────────────────────────┘

Key Feature:
  IMMUTABLE! Once created, never changed
  → Complete audit trail
  → Proof in disputes
```

## 10. API Response Format

### Success (201 Created)

```json
{
  "statusCode": 201,
  "message": "Transfer completed successfully",
  "code": "TRANSFER_COMPLETED",
  "data": {
    "transaction_id": "txn-uuid",
    "status": "completed",
    "amount": 5000,
    "currency": "NGN",
    "timestamp": "2025-01-25T10:05:00Z"
  }
}
```

### Error (400 Bad Request)

```json
{
  "statusCode": 400,
  "message": "Invalid amount. Minimum is 1000 NGN",
  "code": "VALIDATION_ERROR",
  "details": ["amount must be a positive number"]
}
```

### Error (422 Unprocessable)

```json
{
  "statusCode": 422,
  "message": "Insufficient balance. Available: 1000, Requested: 5000",
  "code": "INSUFFICIENT_BALANCE"
}
```

## Key Takeaways

1. **DECIMAL for money** - Exact values, no rounding errors
2. **Locked balance** - Prevents spending same money twice
3. **Row locking** - Prevents database race conditions
4. **ACID transactions** - All-or-nothing updates
5. **Idempotency keys** - Prevents duplicate charges
6. **Immutable transactions** - Permanent audit trail
7. **Proper validation** - Catch errors early
8. **Comprehensive error handling** - Graceful failure

## Real-World Analogy

Imagine a physical bank vault:

```
Transfer process:

1. You walk in with ₦5,000
2. Teller LOCKS the vault (FOR UPDATE)
   - No one else can access vault
3. Teller takes your ₦5,000 and puts it in a SEPARATE TRAY (locked_balance)
   - Your ₦5,000 is reserved
   - You can't spend it anymore
   - Another teller can't give it out
4. Teller writes down transaction in PERMANENT LOG (immutable)
   - Can never erase it
   - Proof transaction happened
5. Teller hands ₦5,000 to recipient
   - Both people's balances updated
6. Teller UNLOCKS vault (COMMIT)
   - Transaction complete
   - Money officially moved

If something goes wrong:
  → Everything gets reverted (ROLLBACK)
  → Your ₦5,000 goes back in your account
  → No permanent record
  → As if it never happened
```

That's how our Wallet Service works! 🏦
