# Emergency Ambulance Dispatch and Route Optimizer
> Archived phase-by-phase notes. Future-tense statements describe the project at that historical phase; the root README is the current guide.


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

## Phase 5 — ambulance management

Migration 004 adds vehicle type, equipment capability flags, operator confirmation time, GPS capture timestamp and operational reason, expands vehicle status and location source, creates status history, and records location receipt time and reporting actor. It enforces at most one vehicle per driver with a unique nullable foreign-key index. If the legacy database has duplicate driver assignments, the migration refuses to modify it until operators reconcile duplicates; existing rows are never silently removed. Legacy GPS timestamps and capabilities are not invented or assumed verified.

Fleet statuses: offline, available, dispatched, maintenance, breakdown. Registration starts offline. All profile/driver edits require a fleet operator (admin/dispatcher) and are blocked during an active assignment. Driver assignment requires an enabled driver account that has completed any mandatory password change; reassigning a driver invalidates the vehicle's latest GPS and makes an available vehicle offline. Manual status edits cannot set dispatched, bypass an active assignment, or clear a breakdown without fleet maintenance review. A breakdown during dispatch preserves the active assignment for dispatcher recovery, which is scheduled for Phase 10. When a case is closed, the vehicle is released; broken or maintenance vehicles stay out of service.

Fleet eligibility requires available status, a ready assigned driver, no active assignment, known vehicle type and confirmed capabilities, coordinates reported within the last 120 seconds by capture and receipt time, and device-reported location (or explicitly opt-in simulated location). Manual and unknown sources are never dispatch-eligible. The client reports source and capture time; device location is not cryptographically attested. Confirmed equipment flags are operator-entered inventory metadata, not verified clinical capability or patient suitability. Future Phase 6 must lock the vehicle and re-check all criteria in its assignment transaction. Fleet mutations lock the vehicle; do not insert dispatch records directly outside that workflow. 

API:
- GET /api/ambulances — scoped searchable inventory (q vehicle/driver, status, type, eligibility, page, limit, include_simulated=true/false)
- GET /api/ambulances/available — fleet operator only; same pagination, strict eligibility (not merely status)
- GET /api/ambulances/drivers — fleet operator, up to 500 ready drivers with current vehicle
- POST /api/ambulances and PATCH /api/ambulances/:id — fleet operator, vehicle_number, vehicle_type (unknown/basic/advanced/critical_care), boolean has_oxygen, has_defibrillator, has_ventilator, capabilities_confirmed
- PATCH /api/ambulances/:id/driver — fleet operator, driver_id or null
- PATCH /api/ambulances/:id/status — operator or assigned driver, status and required reason for breakdown/maintenance/offline
- PATCH /api/ambulances/:id/location — operator or assigned driver; latitude, longitude, source (manual/device/simulated), captured_at ISO UTC (required for device/simulated). Future timestamps beyond 5 seconds and reports older than 24 hours are rejected. Out-of-order/duplicate timestamps are rejected and not persisted. Location and history update atomically.
- GET /api/ambulances/:id/history — fleet operator or current driver, latest 100 status and location history records; a driver sees only location reports they submitted. Hospital staff sees current incoming ambulance details only, not history.

Browser fleet page supports registration, capability updates, driver assignment, status reasons, opt-in demo location, browser geolocation, history, scoped inventory and filters. It is not continuous GPS tracking; Phase 8 will implement live tracking. Demo vehicles must be assessed/updated by an operator before they become eligible. Location and capability reporting are synthetic in tests. Phase 5 integration uses a separate mock vehicle and driver and verifies eligible/ineligible states, real MySQL uniqueness, breakdown preservation, release, maintenance and recovery. Production needs retention/privacy review and trusted location ingestion.

### Phase 6 — operator-confirmed dispatch

From a pending emergency, an admin or dispatcher can specify the exact vehicle type (or any) and required equipment, preview eligible vehicles, and confirm the recommended or manually chosen candidate. Manual selection requires a reason. Requirements are operator-entered, not inferred from severity or a clinical assessment.

- Fresh device GPS, a ready driver, verified vehicle capabilities, availability and no active assignment are required.
- Up to ten nearest eligible vehicles are shortlisted by Haversine distance, then ranked by road-network estimated duration, distance and ID. This is a bounded shortlist, not a guarantee of fleet-wide optimality.
- Set server-side `ROUTING_BASE_URL` to a trusted OSRM instance to enable its driving table API. It receives emergency and shortlisted vehicle coordinates only; use a self-hosted or otherwise explicitly approved provider for sensitive locations. No public endpoint is configured by default. No real-time traffic data is included.
- If the provider is unconfigured or fails, the entire shortlist uses a clearly marked approximation (straight-line × 1.3 at an illustrative 30 km/h). Unreachable results from a valid road matrix are excluded. Simulation considers simulated-location vehicles only, never calls external routing, and uses labelled simulated estimates. All non-road estimates require explicit operator confirmation.
- `POST /api/emergencies/:id/dispatch/preview` accepts `vehicle_type`, optional boolean `has_oxygen`, `has_defibrillator`, `has_ventilator`, and `simulation`. `POST /api/emergencies/:id/dispatch` accepts those same fields plus `mode` (automatic/manual), confirmed `ambulance_id`, optional `allow_approximate`, and mandatory `override_reason` for manual mode. The server recomputes estimates and checks eligibility under locks before committing; conflicts return 409 and require a refreshed preview.
- Assignment, active reservation, emergency/fleet status, history, audit and queued driver notification are persisted in one transaction. Notification delivery/UI and full route geometry are not part of this phase. Existing terminal-status release logic frees the reservation.

Migration 005 adds nullable requirements and override reason to dispatch assignments; existing records are retained. This is a portfolio prototype, not validated emergency dispatch software.

### Phase 7 — route optimization and navigation support

The detailed route is derived from the active dispatch, never client-provided coordinates. Dispatched and en-route cases travel to the emergency scene; transporting cases use the assigned operational hospital with valid coordinates. On-scene cases have no travel leg. Hospital selection itself is a separate upcoming phase.

- The trusted, optional server-side OSRM Route endpoint returns a full GeoJSON route, maneuver steps and up to two alternatives. The fastest returned duration wins, with distance as tie-breaker; alternative summaries are displayed. This is not live-traffic or emergency-vehicle-specific routing.
- No provider or provider failure produces a labelled illustrative approximation with **no road geometry or maneuver list**. An explicit no-road-route response returns 422 rather than fabricating road guidance. Simulated assignments never query the provider.
- Only the assigned driver and admin/dispatcher can view and refresh the active route. GPS must be fresh, from the matching device/simulation mode, and the vehicle must still be dispatched. The server rechecks the active reservation, leg, destination and GPS snapshot under row locks before persisting. Provider calls happen outside the transaction.
- GET /api/emergencies/:id/route returns the current detailed route (or a reason it is unavailable) and latest 20 historical estimate summaries. A new GPS capture, changed destination, invalid vehicle state or route older than 120 seconds invalidates its current guidance. POST /api/emergencies/:id/route/refresh accepts an empty body only and calculates/persists a route; refreshes are limited to one every 15 seconds per assignment/leg. Conflicting requests return 409 or 429.
- Migration 006 adds nullable leg, context, steps and alternatives to route history while preserving Phase 6 estimates. The initial assignment estimate remains historical, not overwritten.
- The emergency details view presents a route-shape drawing without external map tiles, estimates, alternative summaries, maneuver list and route history. Refresh is operator-triggered; passive current-route polling does not call OSRM. Continuous GPS tracking and adaptive rerouting are future work. No production routing instance, real patient coordinates or live traffic were used for tests; this is not a validated navigation system.

### Phase 8 — near-real-time fleet tracking

The dashboard's Fleet tracking page uses authenticated, non-overlapping polling approximately every five seconds (not WebSockets). Driver location sharing is opt-in and samples fresh browser geolocation approximately every ten seconds while visible. It stops on explicit stop, page exit, hidden tab, inability to authorize, or ineligible vehicle state. A report already accepted by the server remains in history. Browser location requires HTTPS or localhost and user permission; no background mobile tracking is guaranteed. The separate synthetic demo emits fictional coordinates, never accesses device GPS, and is marked simulated.

- GET /api/tracking: scoped, paginated latest position (limit at most 100) with capture/receipt times, freshness, source, optional accuracy in meters, speed in m/s and heading in degrees. Fleet operators see fleet, drivers own vehicle, hospital staff only active transporting vehicles assigned to their hospital. No patient details are returned.
- GET /api/tracking/:id/trail: operators or assigned driver only; latest 100 same-source observations from last 15 minutes, drivers only see their own reports. Hospital staff have no history access.
- POST /api/tracking/:id/report: assigned driver only; numeric coordinates, explicit device/simulated source and fresh ISO UTC capture timestamp required. Optional bounded sensor values; rejects duplicate/out-of-order or stale reports, writes at most once per five seconds, validates vehicle status and active assignment source, atomically persists current position and history. Existing one-shot location reports clear previous sensor metadata.
- Migration 007 adds nullable accuracy, speed and heading columns to current and historical positions. Existing records are retained.
- The tracker depicts reported positions and separate breadcrumb observations on a relative geographic plot without external base-map tiles. Stale, simulated and manual sources are visibly distinguishable; disconnected views clear displayed locations. Sharing-active state is local to the reporting device; fresh GPS is not proof the sharing session is still running. Phase 7 route guidance becomes stale as newer GPS reports arrive and can be refreshed by an operator; automated rerouting is not implemented.
- This prototype is not a validated emergency navigation or location service. The browser source is client-reported, not attested. Production would require a trusted device channel, retention policy, secure deployment, map-provider approval and load testing. CI tests only synthetic coordinate data.

### Phase 9 — hospital management and operator-confirmed selection

Admin/dispatcher users register and edit hospital profiles and operational status; administrators assign or transfer existing hospital staff users. Hospital staff see and verify only their assigned hospital. Capacity is explicitly verified by an authorized operator/staff member, with a server timestamp and verifying user. A 15-minute expiry prevents stale reports driving selection; changing hospital coordinates or operational status invalidates verification.

- GET /api/hospitals lists up to 500 authorized hospital profiles, reported capacity and unreserved capacity. POST /api/hospitals and PATCH /api/hospitals/:id accept name, address, numeric coordinates and operational flag. PUT /api/hospitals/:id/capacity accepts nonnegative integer er_available, icu_available, beds_available and confirmed=true. Counts represent physical available slots before open case reservations, with general beds distinct from ER/ICU. GET /api/hospitals/staff and PUT /api/hospitals/:id/staff (user_id) are admin-only.
- POST /api/emergencies/:id/hospital/preview accepts resource_kind (er, icu or bed). The operator specifies resource requirements; there is no automated diagnosis, clinical triage or guaranteed admission. Active dispatch required. For pre-transport cases rank from scene coordinates; during transport require fresh matching ambulance GPS. Filter operational, geolocated hospitals with verified unreserved capacity; shortlist ten closest and rank by OSRM road-network duration, distance, remaining capacity and ID. Routing failure falls back to labelled approximation; simulated assignment never contacts the provider. Valid unreachable routes are excluded.
- POST /api/emergencies/:id/hospital accepts the same resource_kind plus confirmed hospital_id, mode (automatic/manual), boolean allow_approximate, and override_reason for manual selection or destination change. Operator confirmation is mandatory. Before commit, lock emergency, active dispatch, vehicle, reservation and hospital rows, recheck origin, operational state and capacity; reject races with 409. The transaction writes a reservation, assigned hospital, history, audit and queued hospital-staff notification. No real hospital admission is made.
- Migration 008 adds verifying actor, one current hospital reservation per emergency, and immutable selection/release history. Open reservations subtract from reported capacity. Reassignment releases the previous reservation; cancellation releases the reservation; resolution releases it and invalidates reported capacity until staff reverify after handoff. Existing legacy cases keep assigned hospital IDs without inventing reservations. Transport requires an assigned operational hospital. An unavailable hospital can be reassigned; the prior reservation remains until reassigned or case closes. No clinical capacity or occupancy is inferred.
- The hospital directory, capacity verification, staff mapping and emergency hospital selection UI are integrated with the existing route system. The hospital travel leg uses the selected destination. CI uses synthetic data only; OSRM is not deployed or live-tested. This is a portfolio prototype and is not suitable for real emergency operations without clinical, operational and security validation.

### Phase 10 — notifications, exception handling and operational recovery

The dashboard includes a recipient-scoped notification inbox with unread count, read/unread filtering, pagination, individual and bulk acknowledgement, and authorized case links. In-app notifications are durable MySQL records polled approximately every ten seconds; there is no SMS, email, external push or guaranteed delivery. Migration 009 adds nullable case references and operational priority; legacy notifications remain readable. Read means acknowledged in the inbox, not acted upon. The API never accepts arbitrary recipient IDs or notification text.

- GET /api/notifications (page, limit, unread), PATCH /api/notifications/:id/read and PATCH /api/notifications/read-all use the authenticated account only. Mark-read is idempotent. Cross-account IDs return 404. In-app events include assignment, incoming hospital, destination/reassignment, status progression, active vehicle breakdown and hospital closure. Case notifications exclude patient names/locations; role-scoped case detail still controls access.
- GET /api/operations/exceptions (admin/dispatcher) derives the current exception queue from up to 500 open cases, in severity/creation order, and reports truncation. It flags pending dispatch (not proof that no eligible vehicle exists), inconsistent reservations, unavailable or broken-down vehicles, missing/stale GPS, missing or unavailable hospital destinations, stale reserved capacity and degraded route estimates. This is a polling dashboard, not background monitoring or a guaranteed alert delivery service. Existing hospital reassignment and route refresh controls are accessed through case links.
- POST /api/operations/:id/replacement/preview accepts an empty body and ranks vehicles against the original complete resource and simulation requirements. POST /api/operations/:id/replacement accepts ambulance_id, reason and allow_approximate (boolean). Only active pre-arrival dispatched/en-route cases with a broken-down vehicle are eligible. No candidate leaves the old assignment intact. During on-scene/transporting cases or legacy incomplete requirements, escalation to coordinated human handover is required; this prototype does not model patient transfer.
- Replacement confirmation recalculates ranking, requires explicit non-road estimate acknowledgement, locks the case/active assignment/vehicles/driver, revalidates fresh eligibility and uses the unique active reservation constraints. It releases the previous assignment, preserves the broken vehicle's breakdown status, reserves the substitute, sets case status to dispatched for its new journey, preserves any hospital reservation, records a new estimate and audit/status history, and notifies old/new drivers and relevant operators/staff. Conflicts return 409; there is no unattended redispatch.
- Tests use synthetic vehicles and cases to verify access, idempotent notification acknowledgement, concurrent replacement, preserved hospital reservation, blocked post-arrival recovery and terminal release. This academic prototype is not a certified emergency response, navigation or alerting service.

### Phase 11 — dashboard and analytics

A role-filtered operations console presents database-derived totals, scoped priority active cases and unread notifications. Operator-only historical reports use UTC 7/30/90-day windows, daily creation/resolution events, status and severity of created cases, and means over qualifying recorded timestamps. First assignment is deduplicated per case; missing or invalid chronology is excluded. No patient names or location data appear in these reports. See the root README for the current deployment instructions.
