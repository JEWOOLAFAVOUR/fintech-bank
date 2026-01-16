# 🏦 Fintech Bank

A production-grade fintech platform built with event-driven microservices, featuring payment processing, multi-currency wallets, secure escrow, fraud detection, and complete settlement infrastructure.

**Building in public. Learn enterprise fintech architecture.**

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- Docker & Docker Compose
- Git

### Installation

```bash
# Clone repository
git clone <your-repo>
cd fintech-bank

# Copy environment variables
cp .env.example .env

# Start all services
docker-compose up -d

# Check services are running
docker-compose ps

# View logs
docker-compose logs -f

# Test API Gateway
curl http://localhost:3000/health
```

### First Steps (Try These)

```bash
# 1. Register a user
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "password": "SecurePassword123",
    "firstName": "John",
    "lastName": "Doe"
  }'

# Response: { user_id, email, ... } + status 201

# 2. Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "password": "SecurePassword123"
  }'

# Response: { token, user } - Copy the token!

# 3. Get Profile (using token from step 2)
curl -X GET http://localhost:3000/api/protected/profile \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"

# Response: { user_id, email, ... }
```

---

## 📋 Project Structure

```
fintech-bank/
├── services/                    # All 13 microservices
│   ├── api-gateway/            # Port 3000 - Single entry point
│   │   ├── src/
│   │   │   ├── app.ts          # Express app setup
│   │   │   ├── server.ts       # Server startup
│   │   │   ├── middleware/     # Auth, error, request-id
│   │   │   ├── routes/         # API routes
│   │   │   └── utils/          # Logger, helpers
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── user-service/           # Port 3001 - Auth & user mgmt
│   │   ├── src/
│   │   │   ├── app.ts
│   │   │   ├── server.ts
│   │   │   ├── db/             # Database connection pool
│   │   │   ├── controllers/    # HTTP handlers
│   │   │   ├── services/       # Business logic
│   │   │   ├── middleware/
│   │   │   └── utils/
│   │   ├── migrations/         # SQL schema files
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── wallet-service/         # Future
│   ├── payment-service/        # Future
│   └── ... (9 more services)
│
├── infrastructure/             # Docker, K8s configs
│   ├── docker-compose.yml      # (in root for now)
│   └── kubernetes/             # K8s manifests (later)
│
├── shared/                     # Shared code between services
│   ├── types/                  # TypeScript interfaces
│   ├── utils/                  # Common utilities
│   └── constants/              # Shared constants
│
├── docs/                       # Documentation
├── tests/                      # Integration & load tests
├── scripts/                    # Setup, deploy scripts
│
├── .env                        # Local secrets (never commit!)
├── .env.example                # Template (commit this)
├── .gitignore
├── docker-compose.yml          # Local dev stack
├── package.json                # Monorepo root
├── README.md
└── GUIDE.md                    # Development guide
```

---

## 🛠️ Tech Stack

### Runtime & Language
- **Node.js 18+** - JavaScript runtime
- **TypeScript** - Type safety
- **Express.js** - HTTP framework

### Databases
- **PostgreSQL** - Transactions, ACID compliance (users, payments, wallets)
- **MongoDB** - Flexible schema (audit logs, fraud patterns)
- **Redis** - Cache & rate limiting
- **Elasticsearch** - Log searching (later)

### Messaging
- **RabbitMQ** - Event-driven microservices communication
- **Kafka** - Optional high-throughput alternative

### Infrastructure
- **Docker** - Containerization
- **Docker Compose** - Local orchestration
- **Kubernetes** - Production orchestration (later)

### Observability
- **Winston** - Structured JSON logging
- **Prometheus + Grafana** - Metrics & dashboards
- **ELK Stack** - Centralized logging (later)
- **Sentry** - Error tracking (later)

### Testing
- **Jest** - Unit testing
- **Supertest** - HTTP testing
- **K6** - Load testing

### External Services (Mocked First)
- **Paystack** - Payment processing
- **Mono** - Virtual bank accounts
- **Sendgrid** - Email
- **Twilio** - SMS
- **Firebase** - Push notifications

---

## 📚 Architecture Overview

### Microservices (13 Total)

| Service | Port | Purpose |
|---------|------|---------|
| API Gateway | 3000 | Auth, routing, rate limiting |
| User Service | 3001 | Registration, KYC, auth |
| Wallet Service | 3002 | Wallets, conversions, balance |
| Payment Service | 3003 | Process payments, refunds |
| Escrow Service | 3004 | Hold funds, disputes |
| Billing Service | 3005 | Subscriptions, recurring |
| Fraud Service | 3006 | Fraud detection, scoring |
| Commission Service | 3007 | Split payments, marketplace |
| Notification Service | 3008 | Email, SMS, push, webhooks |
| Settlement Service | 3009 | Batch payouts, reconciliation |
| Webhook Service | 3010 | Reliable webhook delivery |
| Audit Service | 3011 | Immutable audit logs |
| Rate Limiter Service | 3012 | DDoS protection, quotas |
| Virtual Account Service | 3013 | Virtual bank accounts |

### Communication Flow

```
Client Request
    ↓
API Gateway (Auth, Rate Limit, Route)
    ↓
Microservice (Business Logic, DB)
    ↓
Publish Event to RabbitMQ (if needed)
    ↓
Other Services Subscribe (Async)
    ↓
Response to Client
```

### Example: Payment Flow

```
1. Client sends: POST /api/payments { amount, recipient }
2. API Gateway validates JWT, rate checks
3. Payment Service receives request
4. Debit buyer wallet, credit seller wallet
5. Publish "payment.created" event
6. Services subscribe:
   - Fraud Service: Analyze
   - Notification Service: Send email
   - Settlement Service: Queue for batch
   - Audit Service: Log action
7. Return response to client
```

---

## 🔐 Security

### Authentication
- **JWT tokens** (24h expiry)
- **Bcrypt password hashing** (10 rounds)
- **Optional MFA** (later)

### Data Protection
- **HTTPS/TLS** everywhere
- **AES-256-GCM** for sensitive fields
- **Never store raw card data** (tokenize instead)
- **PCI-DSS compliance** basics

### API Security
- **Rate limiting** per user/IP
- **Input validation** with Joi
- **Webhook signing** with HMAC
- **Idempotency keys** for payments
- **CORS** protection

### Compliance
- **KYC/AML screening**
- **Audit logging** (immutable)
- **PII masking** in logs
- **GDPR compliance** (delete, export)

---

## 📖 Key Concepts Explained

### Event-Driven Architecture
Instead of services calling each other directly:
```
OLD WAY:
Payment Service → Call Notification Service
                → Call Settlement Service
                (blocking, tightly coupled)

NEW WAY (Event-driven):
Payment Service → Publish "payment.created" event to RabbitMQ
                ↓
Multiple services subscribe asynchronously:
├─ Notification Service (send email)
├─ Settlement Service (queue for batch)
├─ Fraud Service (analyze)
└─ Audit Service (log)
(non-blocking, loosely coupled)
```

### Idempotency
"Same request twice = same result (not duplicated)"
```
User clicks "Send ₦1000" twice (network glitch)
→ First request creates transfer, returns ID "txn_123"
→ Second request with same idempotency key "req_abc"
→ System returns same ID "txn_123" (not new txn)
→ User is safe (no double charge)
```

### Transactions (ACID)
"All-or-nothing operations"
```
BEGIN TRANSACTION
  ├─ Debit sender wallet: -₦1000
  ├─ Credit recipient wallet: +₦1000
  └─ Create transaction record
If any step fails → ROLLBACK all
If all succeed → COMMIT all
(no partial updates!)
```

### Connection Pool
"Reuse database connections"
```
Without pool: 100 requests → 100 new connections (slow)
With pool: 100 requests → 20 connections reused (fast)
```

---

## 🚀 Development Workflow

### Daily Development

```bash
# 1. Start services
docker-compose up -d

# 2. Check logs
docker-compose logs -f user-service

# 3. Code & test
# ... make changes ...

# 4. Run tests
npm test

# 5. Commit & push
git add .
git commit -m "feat: add KYC verification"
git push origin feature/kyc

# 6. Create PR
# ... review, merge ...

# 7. Stop services (end of day)
docker-compose down
```

### Debugging

```bash
# View all logs
docker-compose logs

# Follow specific service
docker-compose logs -f user-service

# See last 100 lines
docker-compose logs --tail=100

# Get into container
docker exec -it fintech-user-service bash

# Run migrations manually
docker exec -it fintech-postgres psql -U postgres -d fintech_bank -f /migrations/001_create_users_table.sql
```

### Testing the API

```bash
# Use curl
curl -X GET http://localhost:3000/health

# Or use Postman
# Import POSTMAN_COLLECTION.json (create later)

# Or use REST Client extension in VS Code
# Create api.rest file with requests
```

---

## 📊 Database Schema

### Users Table
```sql
id (UUID) → Primary key
email (VARCHAR) → Unique, indexed
password_hash (VARCHAR) → Bcrypt hashed
first_name, last_name → User info
kyc_status → 'pending', 'approved', 'rejected'
kyc_verified_at → When KYC completed
account_status → 'active', 'suspended', 'deleted'
role → 'consumer', 'business', 'admin'
created_at → Timestamp
updated_at → Timestamp
```

---

## 🔄 Build Order (Weekly Milestones)

### Week 1-2: Foundation
- ✅ API Gateway (this sprint)
- ✅ User Service + Auth + KYC Mock
- ✅ Docker Compose setup
- **Deliverable**: Register & login working

### Week 3-4: Wallet
- Wallet Service
- Multi-currency support
- Balance management
- **Deliverable**: Users have wallets

### Week 5-6: Payments
- Payment Service
- Paystack integration (mocked)
- Idempotency
- **Deliverable**: Users can pay

### Week 7: Escrow
- Escrow Service
- Fund holding
- Dispute handling
- **Deliverable**: Safe marketplace transactions

... (continuing for all 13 services)

---

## 🎯 Next Steps

1. **Verify Setup**
   ```bash
   docker-compose up -d
   docker-compose ps  # Should see 5 services running
   curl http://localhost:3000/health
   curl http://localhost:3001/health
   ```

2. **Create First User**
   ```bash
   curl -X POST http://localhost:3000/api/auth/register ...
   ```

3. **Read GUIDE.md**
   - Architecture details
   - Security deep-dive
   - Build roadmap

4. **Start Building**
   - Pick a service from Week 3-4
   - Follow patterns from api-gateway + user-service
   - Build in public!

---

## 📚 Resources

- [GUIDE.md](./GUIDE.md) - Complete development guide
- [PostgreSQL Docs](https://www.postgresql.org/docs/)
- [MongoDB Docs](https://docs.mongodb.com/)
- [RabbitMQ Docs](https://www.rabbitmq.com/documentation.html)
- [Express.js Docs](https://expressjs.com/)
- [TypeScript Docs](https://www.typescriptlang.org/docs/)

---

## 📄 License

MIT License - Feel free to use this for learning!

---

## 🤝 Contributing

Building in public! Share your progress:
- Twitter/X: Tag #FintechBank #BuiltPublic
- GitHub: Star the repo
- Issues: Report bugs or request features

---

**Made with ❤️ by the Fintech Bank team**
