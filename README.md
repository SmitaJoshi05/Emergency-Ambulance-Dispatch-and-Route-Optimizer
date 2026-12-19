# Emergency Ambulance Dispatch & Route Optimizer

A full-stack academic prototype for coordinating emergency cases, ambulance allocation, reported fleet positions, hospital resource reservations and operational follow-up. It demonstrates constraint-aware dispatch, transactional consistency, role-based access and a responsive operations console.

**Portfolio demonstration only — not a certified emergency response, navigation or clinical system. Use synthetic data.**

## Why this project

Emergency coordination requires more than choosing the geographically nearest vehicle. A dispatcher should see vehicle readiness, equipment, location freshness, route reliability and hospital capacity before confirming an assignment. This prototype models those constraints and preserves an auditable case lifecycle.

## Implemented capabilities

| Area | Functionality |
|---|---|
| Authentication | JWT access tokens, rotating HttpOnly refresh cookies, session revocation, password controls and four backend-enforced roles |
| Emergency workflow | Priority queue, reference IDs, search, lifecycle validation and status history |
| Fleet management | Driver assignment, equipment verification, availability, GPS freshness and status/location history |
| Dispatch | Eligibility filters, Haversine shortlist, optional OSRM ranking, operator confirmation, atomic unique reservation |
| Routing and tracking | Scene/hospital legs, labelled estimates, reported location polling, stale/simulated source indicators |
| Hospital coordination | Staff scoping, expiring verified capacity, hospital ranking, atomic reservations and release |
| Recovery | In-app notifications, exception queue and confirmed pre-arrival breakdown replacement |
| Dashboards | Role-specific operational counts, historical 7/30/90-day charts and recorded assignment/resolution intervals |

## Application screenshots

Captured from the running Docker Compose application with synthetic demonstration cases, simulated vehicle positions and demo hospital capacities. Click any preview to view the full-resolution screenshot.

### Operations dashboard

[![Operations overview showing active emergencies, fleet status and priority cases](docs/screenshots/02-operations-dashboard.png)](docs/screenshots/02-operations-dashboard.png)

### Emergency coordination and tracking

| Emergency management | Fleet tracking |
| --- | --- |
| [![Emergency priority queue, case status and search](docs/screenshots/03-emergency-management.png)](docs/screenshots/03-emergency-management.png) | [![Reported vehicle positions, source and freshness indicators](docs/screenshots/06-fleet-tracking.png)](docs/screenshots/06-fleet-tracking.png) |

### Hospital coordination and historical analytics

| Hospital capacity | Operational analytics |
| --- | --- |
| [![Verified hospital resources and unreserved capacity](docs/screenshots/07-hospital-capacity.png)](docs/screenshots/07-hospital-capacity.png) | [![Historical emergency activity and recorded timing metrics](docs/screenshots/10-operational-analytics.png)](docs/screenshots/10-operational-analytics.png) |

<details>
<summary><strong>Active dispatch details — expanded workflow</strong></summary>

Operator-confirmed ambulance assignment, destination selection, route estimate and case history.

[![Active dispatch details and case lifecycle](docs/screenshots/04-active-dispatch-details.png)](docs/screenshots/04-active-dispatch-details.png)

</details>

## Architecture

```mermaid
flowchart LR
    U["Admin · Dispatcher · Driver · Hospital staff"] --> W["React operations console"]
    W --> N["Nginx same-origin proxy"]
    N --> A["Express REST API"]
    A --> S["Auth, authorization and domain policies"]
    S --> R["Transaction-aware repositories"]
    R --> DB[("MySQL 8.4")]
    S --> P["Dispatch and route planners"]
    P -. "optional OSRM, trusted instance" .-> O["Road network provider"]
    P -. "simulation or labelled approximation" .-> F["Haversine fallback"]
    DB --> R
```

**Stack:** React 19, Vite, Vitest, React Router, Axios, Node.js 22.12+, Express 5, mysql2, Sequelize migrations/models, MySQL 8.4, bcrypt, JWT, Nginx, Docker Compose and GitHub Actions. The system uses database transactions and unique active-dispatch constraints to avoid competing assignments. It does not dispatch automatically without confirmation.

```mermaid
flowchart TD
    E["Pending emergency"] --> P["Preview eligible vehicles"]
    P --> C["Operator confirms assignment"]
    C --> D["Dispatched"]
    D --> R["En route"]
    R --> S["On scene"]
    S --> H["Confirm hospital and resource reservation"]
    H --> T["Transporting"]
    T --> X["Resolved; release dispatch and reservation"]
    D --> B["Breakdown exception"]
    R --> B
    B --> C
    E -. "operator cancellation" .-> Z["Cancelled"]
    D -. "operator cancellation" .-> Z
    R -. "operator cancellation" .-> Z
    S -. "operator cancellation" .-> Z
    T -. "operator cancellation" .-> Z
```

Hospital selection may occur before arrival; the diagram shows one typical sequence. Post-arrival breakdown recovery requires coordinated human escalation rather than automated patient transfer.

## Quick start

Install Docker and Compose v2. Copy .env.example to .env and provide strong unique database passwords, a JWT signing secret of at least 32 characters and a demo password of 12–72 bytes. Do not commit .env.

```sh
docker compose up -d --build --wait
docker compose exec backend npm run db:seed
```

Open **http://localhost:3000**. The UI and API are served through one browser origin; health is available at http://localhost:3000/health. Sign in as one of the seeded demo users:

| Account | Role |
|---|---|
| admin@demo.invalid | Administration and operations |
| dispatcher@demo.invalid | Dispatch and fleet operations |
| driver@demo.invalid | Assigned vehicle, tracking and case progression |
| hospital_staff@demo.invalid | Assigned hospital, capacity and incoming cases |

Use the configured DEMO_ADMIN_PASSWORD. Demo seeding is development-only and will not overwrite existing accounts. The seed provides an offline vehicle and a hospital; an operator must confirm vehicle equipment, mark it available after driver assignment, report a matching simulated position, and verify hospital capacity before dispatch. Use simulation and explicitly acknowledge simulated estimates. See the [deployment guide](docs/deployment.md) for local development without Docker, configuration, TLS boundaries and migration safety.

## Repository structure

```text
backend/
  config/           Database and environment configuration
  controllers/      HTTP response handlers
  middleware/       Authentication and access policy
  migrations/       Versioned MySQL schema changes (001–009)
  models/           Sequelize schema definitions
  repositories/     Scoped queries and transactional updates
  routes/           REST endpoints
  services/         Validation, dispatch, routing and domain policies
  test/             Unit and MySQL integration tests
frontend/
  public/           Application metadata
  src/components/  Shared operational interface
  src/pages/       Role-aware application screens
  src/context/     In-memory authentication session
docs/              API, deployment and implementation history
scripts/           Isolated synthetic release smoke tests
.github/workflows/ Continuous integration
```

## Tests

```sh
cd backend && npm ci && npm test
# From the repository root, in a separate terminal:
cd frontend && npm ci && npm test && npm run build
```

CI runs migrations and seeding twice against an isolated MySQL database, checks concurrency, role/record access, lifecycle transitions, location validation, capacity, notifications and analytics, and verifies the frontend build. The release smoke script is designed to exercise the same-origin container stack using synthetic records. On a **fresh disposable Compose demo**, set DEMO_ADMIN_PASSWORD in the shell and run `node scripts/smoke.mjs`. This mutates demo records; do not run against live data or a previously used fixture database.

## Security and limitations

- Prepared SQL statements, scoped records, server-side session validation and role enforcement; transactionally recorded assignment/history, no patient names in analytics/notifications.
- OSRM is optional and not a guarantee of live traffic or safe navigation. No real-time traffic optimization, clinical triage, medical advice, guaranteed delivery, or live hospital admission.
- Client-reported GPS is not attested. The tracking plot is relative, not a road map. Analytics measure recorded event intervals, not actual response times.
- This prototype has not been independently penetration-tested, clinically validated, load-tested or certified. Current deployment constraints and release checks are documented in [deployment.md](docs/deployment.md).

## Documentation

- [REST API reference](docs/api.md)
- [Deployment and security boundaries](docs/deployment.md)
- [Implementation history and design decisions](docs/development-history.md)
- [GitHub Actions](https://github.com/SmitaJoshi05/emergency-ambulance-route-optimizer/actions)

Built as an academic software engineering and cybersecurity portfolio project.
