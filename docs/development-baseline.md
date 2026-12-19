# Development baseline

Audited revision: `e26f4f22e035ceb6dcc1b00c3035bf36e50cc181`.

The application currently uses Express, mysql2 parameterized queries, React, React Router, Axios, bcryptjs and JWT. It has basic authentication, emergency and ambulance endpoints, but no Sequelize models, migrations, dispatch engine, routing provider, sockets, hospital management, analytics or automated application tests. The installed MySQL schema and records have not been verified.

## Immediate remediation

- Stop tracking backend/.env and installed node_modules; do not commit actual credentials.
- Rotate previously exposed database credentials and JWT secret; invalidate existing JWTs. Removing a tracked file does not remove historical copies.
- Use backend/.env.example and frontend/.env.example for local configuration.
- Install backend dependencies with npm ci. Frontend currently lacks a committed lockfile; generate and retain one after compatibility checks.
- Before schema changes, inspect the actual schema using database-inspection.sql. Keep any patient/user records and database backups private.
- Do not run destructive synchronization or schema migration against existing records before testing on an isolated copy.

## Phase sequence

1. Repository audit.
2. Repository hygiene, architecture, schema baseline and migrations.
3. Authentication and authorization.
4. Emergency lifecycle.
5. Ambulance lifecycle and GPS.
6. Transactional ETA-based allocation.
7. Routing provider integration.
8. Authenticated real-time tracking.
9. Priority scheduling and hospital capacity.
10. Rerouting, recovery and audit logging.
11. Role-specific frontend integration.
12. Automated testing, CI and deployment documentation.

This is a development and demonstration project, not a validated emergency response system. Standard OSRM estimates are not live traffic data. Never send real patient information to public demonstration services.
