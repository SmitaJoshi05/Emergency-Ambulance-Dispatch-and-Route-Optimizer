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

## Phase 3 — authentication and authorization

Login issues a 15-minute HS256 access JWT with fixed issuer/audience and a server-side session ID. The browser keeps the access token in memory only. The seven-day absolute refresh session uses a random opaque token in an HttpOnly, SameSite=Strict cookie scoped to `/api/auth`; the database stores only a SHA-256 hash. Refresh rotates the token atomically; a superseded token is rejected. Logout, password change, and admin password reset revoke affected server-side sessions. Protected requests check session status and the user's current role/status in MySQL. Production sets the cookie Secure automatically; deploy frontend and API on the same site over HTTPS and set CORS_ORIGIN to the exact frontend origin. Local HTTP is for isolated development only.

Phase 3 adds migration 002 (auth_sessions, hospital_staff_assignments and users.must_change_password). Existing migration 001 remains unchanged. Existing access JWTs are intentionally invalid; sign in again. Passwords are bcrypt-hashed (cost 12 for new/reset passwords), minimum 12 characters, maximum 72 UTF-8 bytes. Five failed attempts lock an account for 15 minutes, with generic login errors. IP-based throttling runs in process with bounded memory; for multiple instances deploy a shared rate-limiting store and configure trusted proxy topology explicitly (the app does not trust forwarded IP headers by default). Rotate old keys and credentials. Audit logs contain action, actor, target, outcome, timestamp; never raw passwords or tokens.

| Endpoint | Method | Access |
|---|---|---|
| /api/auth/login | POST | public, throttled |
| /api/auth/refresh | POST | refresh cookie, origin checks |
| /api/auth/logout | POST | refresh cookie, origin checks |
| /api/auth/me | GET | authenticated |
| /api/auth/register | POST | administrator |
| /api/auth/password/change | POST | authenticated, including temporary password |
| /api/auth/users/:id/password-reset | POST | administrator reauthentication |

Register with name, email, password, role and (for hospital_staff only) numeric hospital_id. New users must change their temporary password before accessing protected resources. Admin recovery requires adminPassword and temporaryPassword; communicate the temporary password through an approved separate channel. Password change expects currentPassword and newPassword. Recovery revokes all target sessions and clears the lockout, but does not enable disabled accounts. There is no public email reset or MFA in this phase. Admin recovery and registration are API operations; the browser has a password-change page.

Drivers see only emergencies assigned to their own ambulance and may access/update their own vehicle. Hospital staff sees only emergencies assigned to its mapped hospital and ambulances assigned to dispatched emergencies at that hospital. Unmapped staff receives no records. Admin and dispatcher retain operational access. This scope is enforced on the backend; resource-assignment administration and clinical data minimization are later phases.

The refresh cookie is same-site and shared across tabs; concurrent cross-tab refresh may require reauthentication if a stale refresh is rejected. No refresh grace window is used. Expired session-retention cleanup and multi-instance throttling are deployment follow-ups. Integration tests run against a fresh isolated MySQL database using `node --test test/auth.integration.js` after migration, seed and Phase 2 integration.


## Phase 4 — emergency management

Migration 003 preserves prior records, adds unique UUID reference IDs (backfilled on legacy records), update/cancellation timestamps, expanded status enums, and an optional operational note on status history. Existing history is preserved; no fabricated historical events are created. Creation and accepted state changes write the emergency, status history and audit event in one MySQL transaction. A row lock serializes competing updates.

Lifecycle: pending → dispatched → en_route → on_scene → transporting → resolved. Administrator or dispatcher can cancel a non-terminal emergency with a required operational reason. Drivers can advance only emergencies assigned to their vehicle; hospital staff is read-only and hospital-scoped. No reopening or skipping states. A valid matching active dispatch and dispatched ambulance are required to mark dispatched or advance/resolved. The future dispatch engine will create that assignment transaction; Phase 4 does not invent or auto-assign an ambulance. Closing an active case releases its matching dispatch and makes its dispatched ambulance available; a maintenance vehicle stays in maintenance. Legacy inconsistent assignments require operator review.

Endpoints:
- POST /api/emergencies: operator-entered severity (low/medium/critical), latitude and longitude required; optional bounded patient_name, location_address and description. Server owns status, reference and creation metadata.
- GET /api/emergencies: scoped queue, defaults to active, priority order (severity then oldest first), page=1, limit=20 (maximum 100). Filters: status (active/all or exact), severity (all/low/medium/critical), sort (priority/newest/oldest), q (literal substring of reference, patient or address; maximum 100 characters). Returns count, total, page, limit, pages, emergencies. No clinical severity inference.
- GET /api/emergencies/:id: scoped details, assignment readiness and currently supported transition options.
- GET /api/emergencies/:id/history: scoped chronological status events.
- PATCH /api/emergencies/:id/status: status and optional reason, required for cancellation.

The UI exposes server-side search, filters and pagination, reference IDs, detail/history, role- and state-aware actions, and auto refresh. Existing data is not validated against an actual deployed database in this phase. Location and patient data are synthetic in the integration tests; do not enter real patient data into this prototype.

Dispatch fixtures in the Phase 4 integration suite represent a valid active assignment for testing state progression; no live dispatch engine is present yet. Test: node --test test/emergency.integration.js on the isolated migrated and seeded CI database, before auth.integration.js (which intentionally changes demo account state). Patient-data minimization and long-term historical driver access are future policy decisions.
