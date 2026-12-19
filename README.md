# Emergency Ambulance Dispatch and Route Optimizer

An academic emergency operations prototype. The current foundation supports login, role-gated emergency and ambulance APIs, and a versioned MySQL schema. Automated dispatch, routing, live tracking and hospital coordination are future phases. Not suitable for use in actual emergency operations.

## Local development

Prerequisites: Node.js 22, npm and MySQL 8.4 (or Docker Compose). Use a **new empty database**, not an existing patient database.

### Docker backend

1. Copy root `.env.example` to `.env` and set unique strong database passwords, a random JWT secret of at least 32 characters, and a separate demo password of at least 12 characters. Never commit the populated file.
2. Run `docker compose up --build -d`. The backend runs migration 001 against the empty MySQL database before starting.
3. Run `docker compose exec backend npm run db:seed` to create synthetic demo accounts and vehicle/hospital records.
4. Check `http://localhost:5000/health` (HTTP 200 if database connectivity works).

### Without Docker

Create an empty database and a dedicated non-root MySQL user with privileges on that database. Copy `backend/.env.example` to `backend/.env` and fill in the credentials. Configure DB_SSL_CA to point to the trusted CA for the MySQL server (obtain it directly from the database administrator). Keep hostname verification enabled for non-demo deployments. Docker and CI trust only the CA copied from their own isolated MySQL instance; they disable hostname checking because its auto-generated certificate does not carry the service hostname. No insecure key retrieval is enabled. From `backend/`:

```sh
npm ci
npm run db:migrate
npm run db:seed
npm start
```

From `frontend/`, copy `.env.example` to `.env`, run `npm ci` then `npm start`. Open http://localhost:3000. Login using admin@demo.invalid (or dispatcher, driver, hospital_staff @demo.invalid) and your configured demo password. Do not use real patient data or shared demo credentials outside an isolated environment.

## Database and migration safety

The initial migration creates 12 tables and a migration ledger. Do not use Sequelize sync in deployed environments. Models are defined in `backend/models`; the initial schema is frozen in schema-v1.js. Existing API queries are retained behind repositories using mysql2 while future features may use Sequelize models.

An unversioned or partially migrated database containing any application tables is intentionally rejected without modifying those existing tables. No existing schemas or records were available for this phase. To adopt a legacy database, first use `npm run db:inspect` against it (read-only), take and test a backup, compare actual columns, types, constraints and counts, and then prepare a separate reviewed migration. Never delete production tables to bypass this guard. MySQL DDL auto-commits; interrupted migration 001 requires inspection and recovery on a backup/copy before retrying. A disposable new demo database can be recreated.

Active dispatches enforce one active assignment for each ambulance and emergency, plus consistency with the assignment record. The dispatch transaction itself is planned for Phase 6.

## Credential hygiene

Previously tracked backend environment configuration and dependencies have been removed from the development tree, not rewritten from Git history. Rotate any exposed database passwords and signing keys, invalidate old tokens, and review historical exposure before deploying. No real data should be used in the prototype.

## Tests

Run `npm test` inside backend for model and HTTP foundation tests. The Foundation checks workflow runs migration and seed twice on an isolated MySQL service and executes `node --test test/mysql.integration.js`, covering legacy API behavior and assignment constraints. It must pass before this foundation is considered database-verified.

Phase 3 will introduce improved session and authentication management; broader role and record-level controls, lifecycle enforcement and audit event writers are not yet complete.
