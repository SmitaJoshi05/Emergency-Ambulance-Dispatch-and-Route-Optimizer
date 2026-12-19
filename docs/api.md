# API reference

Base: `/api`. All protected routes require `Authorization: Bearer <access JWT>`. Use JSON bodies and the exact configured browser origin. Responses use JSON except successful logout/password changes (204). 400 = invalid input, 401 = missing/expired authentication, 403 = prohibited role/action, 404 = missing or out-of-scope record, 409 = state/concurrency conflict, 429 = throttled, 500 = generic server failure. IDs are positive integer identifiers. Operators are administrators and dispatchers; users with temporary passwords must change them before using operational endpoints.

| Method and path | Authorization | Key parameters or behavior |
|---|---|---|
| POST /auth/login | Public | email, password; returns access token and refresh cookie |
| POST /auth/refresh | Refresh cookie | Rotates cookie; no body |
| POST /auth/logout | Refresh cookie | Revokes session |
| GET /auth/me | Authenticated | Current user |
| POST /auth/register | Admin | name, email, password, role, hospital_id for staff |
| POST /auth/password/change | Authenticated | currentPassword, newPassword |
| POST /auth/users/:id/password-reset | Admin | adminPassword, temporaryPassword |
| GET /emergencies | All, scoped | status, severity, q, sort, page, limit |
| POST /emergencies | Operators | latitude, longitude, severity; optional patient_name, location_address, description (synthetic only) |
| GET /emergencies/:id | All, scoped | Case detail and allowed transitions |
| GET /emergencies/:id/history | All, scoped | Status history |
| PATCH /emergencies/:id/status | Operators, assigned driver | status; reason required for cancellation (operators only) |
| POST /emergencies/:id/dispatch/preview | Operators | vehicle_type, has_oxygen, has_defibrillator, has_ventilator, simulation |
| POST /emergencies/:id/dispatch | Operators | Preview fields plus mode, ambulance_id, allow_approximate; override_reason for manual |
| GET /emergencies/:id/route | Operators, assigned driver | Current route and history |
| POST /emergencies/:id/route/refresh | Operators, assigned driver | Empty body, server-derived route |
| POST /emergencies/:id/hospital/preview | Operators | resource_kind: er/icu/bed |
| POST /emergencies/:id/hospital | Operators | resource_kind, hospital_id, mode, allow_approximate, override_reason if manual/change |
| GET /ambulances | All, scoped | status, type, eligibility, include_simulated, q, page, limit |
| GET /ambulances/available | Operators | Eligible vehicles |
| GET /ambulances/drivers | Operators | Ready drivers |
| POST /ambulances | Operators | vehicle_number, vehicle_type, three equipment booleans, capabilities_confirmed |
| GET /ambulances/:id | All, scoped | Vehicle details |
| PATCH /ambulances/:id | Operators | Same fields as registration |
| PATCH /ambulances/:id/driver | Operators | driver_id (number or null) |
| PATCH /ambulances/:id/status | Operators, assigned driver | status, reason where required; cannot set dispatched |
| PATCH /ambulances/:id/location | Operators, assigned driver | latitude, longitude, source, captured_at for device/simulated |
| GET /ambulances/:id/history | Operators, assigned driver | Status and location history |
| GET /tracking | All, scoped | page, limit; latest position and freshness |
| GET /tracking/:id/trail | Operators, assigned driver | Recent breadcrumb observations |
| POST /tracking/:id/report | Assigned driver | Numeric latitude/longitude, source=device/simulated, captured_at (UTC ISO), optional accuracy_meters, speed_mps, heading_degrees |
| GET /hospitals | Operators, mapped hospital staff | Directory and verified capacity |
| GET /hospitals/staff | Admin | Staff and current hospital |
| POST /hospitals | Operators | name, address, latitude, longitude, operational |
| PATCH /hospitals/:id | Operators | Same fields as registration |
| PUT /hospitals/:id/capacity | Operators, mapped staff | er_available, icu_available, beds_available, confirmed=true |
| PUT /hospitals/:id/staff | Admin | user_id |
| GET /notifications | All, recipient-scoped | page, limit, unread |
| PATCH /notifications/:id/read | Recipient | Empty body |
| PATCH /notifications/read-all | Recipient | Empty body |
| GET /operations/exceptions | Operators | Derived exception queue |
| POST /operations/:id/replacement/preview | Operators | Empty body |
| POST /operations/:id/replacement | Operators | ambulance_id, reason, allow_approximate |
| GET /dashboard | All, scoped | Operational totals and priority cases |
| GET /analytics | Operators | days=7/30/90, UTC windows |

`GET /health` (outside API) reports database connectivity, without exposing environment details. For a runnable synthetic request sequence, see [scripts/smoke.mjs](../scripts/smoke.mjs); run only against a fresh disposable stack. Detailed policy and migration rationale are preserved in [development history](development-history.md).
