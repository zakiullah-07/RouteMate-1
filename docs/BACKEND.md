# RouteMate backend

This is the server behind the RouteMate web app and the Android (Capacitor) app. It is the
**only** thing that talks to the database and to private storage. The frontend never gets a
database key.

- Runtime: Node 22, Express 4, `ws` for realtime, TypeScript.
- Database: PostgreSQL (Supabase in production). In development and in tests it uses
  [PGlite](https://pglite.dev), an in-process Postgres, so nobody needs a database to run the app.
- Validation: `zod` on every request body.
- API contract: [`docs/openapi.yaml`](openapi.yaml).

## Quick start

```bash
npm install
cp .env.example .env      # nothing needs filling in for local development
npm run dev               # http://localhost:3000, with demo accounts and demo rides
npm test                  # 43 security and API tests, about 10 seconds
npm run lint              # TypeScript check
```

Demo sign-in (development only): Zainab `+92 312 5489210` and the drivers listed on the login
screen use the one-tap demo buttons. Set `DEMO_USER_PASSWORD` and `ADMIN_PASSWORD` in `.env`
if you also want to sign in with a password (the admin is `+92 300 0000001`).

## Layout

```
server.ts                     entry point: config → database → app → listen
server/config.ts              every environment variable; refuses unsafe production config
server/context.ts             wires the services together (one AppContext)
server/app.ts                 Express middleware order, routes, frontend serving
server/db/client.ts           pg / PGlite adapter + migration runner
server/db/repository.ts       ALL SQL lives here (parameterised queries only)
server/domain.ts              database record types
server/views.ts               allow-list serializers: what each kind of client may see
server/http/core.ts           response envelope, errors, validation helpers
server/http/security.ts       headers, CORS, CSRF, HTTPS redirect, global rate limit
server/routes/*.ts            the REST endpoints, one file per area
server/services/auth.ts       sessions, refresh tokens, cookies
server/services/realtime.ts   WebSocket hub (chat, live location, trip stage, notifications)
server/services/documents.ts  encrypted KYC document vault (local disk or Supabase Storage)
server/services/notifier.ts   in-app + realtime + FCM push notifications
server/services/sms.ts        SMS: local aggregator, then Twilio
server/services/push.ts       Firebase Cloud Messaging HTTP v1
server/services/retention.ts  data-retention jobs
server/security/*.ts          passwords, tokens, AES-GCM encryption, TOTP
supabase/migrations/*.sql     the database schema (applied in order)
scripts/                      admin:create, db:migrate, jobs:retention
tests/                        node:test suites (run against a real in-memory Postgres)
```

## Response format

Every JSON reply uses the agreed envelope:

```json
{ "ok": true,  "data": { ... } }
{ "ok": false, "error": "Human-readable message", "code": "MACHINE_CODE", "requestId": "…" }
```

`src/lib/api.ts` (`apiFetch`) unwraps this, so the screens still read `data.user`,
`data.error`, and so on, as they did before. Validation errors use `code: "VALIDATION_ERROR"` and
include `details` (field and message). Every response carries an `X-Request-Id` header; quote it
when reporting a bug.

## Security model

### Sign-in and sessions
| Item | How it works |
|---|---|
| Passwords | scrypt (N=2^15, r=8, p=1), random salt. Policy: 8–128 chars, upper + lower + digit + symbol. Unknown numbers still run a dummy hash, so timing doesn't reveal who is registered. |
| Access token | `rm1.<payload>.<HMAC-SHA256>`, 15 minutes. Signed with a key derived (HKDF) from `AUTH_TOKEN_SECRET`. Every request also checks the session row, so logout takes effect immediately. Kept only in memory by the web app. |
| Refresh token | Random 256-bit value, stored only as a SHA-256 hash. 30-day session. **Rotates on every use.** A replayed old token (after a 30-second grace for parallel tabs) revokes the whole session and is written to the audit log. |
| Where the refresh token lives | Web: `rm_refresh` cookie, `HttpOnly; Secure; SameSite=Lax; Path=/api/auth`. Android app: sent with `X-Client-Platform: mobile`, returned in the body as `refreshToken`, stored with Capacitor secure storage (`setRefreshTokenStore` in `src/lib/api.ts`). |
| Logout / password change / reset | Logout revokes the current session; password change and reset revoke **all** sessions. `POST /api/auth/logout-all` signs out every device. |
| Phone verification | 6-digit SMS code, stored as an HMAC (never in plain text), 5 minutes, 5 attempts, 60-second cooldown, 5 per hour. `REQUIRE_PHONE_VERIFICATION=true` blocks booking and posting until verified. |
| Admin 2FA | Admins need an authenticator app (TOTP, RFC 6238). Login returns `mfaRequired` + a 5-minute `mfaToken`; the code goes to `/api/auth/mfa/verify`. Codes can't be reused. The TOTP secret is stored AES-GCM-encrypted. Admin APIs refuse sessions without 2FA (`403 MFA_REQUIRED`). Create admins with `npm run admin:create`. |

### Data protection
| Item | How it works |
|---|---|
| KYC documents (CNIC, licence, vehicle card, selfie) | File type is checked by content (JPEG/PNG/WebP/PDF only), not by name. EXIF (including GPS) is removed from JPEGs. The file is encrypted with AES-256-GCM **before** storage, bound to its document id, and checked with SHA-256 when read. Storage is private: local disk in development, a private Supabase Storage bucket in production. Only the owner and 2FA admins can open a file, and every admin view is audit-logged. |
| Encryption keys | `DATA_ENCRYPTION_KEYS` holds numbered keys, so keys can be rotated without re-encrypting old files. |
| Phone numbers | Never on the public ride board. A passenger and driver see each other's numbers only while the booking is confirmed; cancelling hides them again. Push notifications never contain phone numbers. |
| Live GPS | Only the driver of the ride can send it, and only while the trip is under way. Only that ride's passengers receive it (REST and WebSocket). It is deleted 24 hours after the trip unless an SOS was raised on the trip. |
| Trip share link (`/?track=…`) | 192-bit random token. Shows the live trip without phone numbers, stops working 24 hours after the trip ends, and hides the location once the trip has ended. |
| Pickup PIN | 4 digits, shown only to the passenger. The driver must ask for it. Locked after 5 wrong tries per booking and 10 per ride in 10 minutes. Compared in constant time. |
| SMS log | Records who, when and which provider, but **never the message body** (codes and phone numbers stay out of the database). |

### Web security
- **Headers:** strict CSP (`default-src 'none'` on the API; an allow-list for the web app and Google Maps), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, `Cache-Control: no-store` on the API. No `X-Powered-By`.
- **CSRF:** state-changing requests from another origin are rejected. Cookie-authenticated `/api/auth/*` calls also need `X-Requested-With` (which a form on another site cannot send).
- **CORS:** a strict allow-list (`CORS_ORIGINS`; `native-app` adds the Capacitor origins).
- **HTTPS:** redirected in production.
- **Request size:** 64 KB normally, 8 MB for document upload.
- **Rate limits** are stored in the database, so they hold across restarts and instances:

| Action | Limit |
|---|---|
| Any request | 300 / minute per IP |
| Sign-in | 30 / 15 min per IP, 10 / 15 min per number |
| Admin 2FA code | 5 / 15 min |
| Register | 10 / hour per IP |
| Forgot password | 10 / hour per IP, 3 / hour per number |
| Booking | 20 / hour |
| Chat | 30 / minute |
| SOS | 5 / 10 min |
| Document upload | 20 / hour |
| Complaints | 10 / day |
| Ride posts | 30 / day |

- **Database:** parameterised SQL only. Seat booking, cancellation, refunds and ratings run in transactions with row locks, so two passengers can never take the last seat (tested with 5 parallel bookings). Wallet balances can't go negative (a `CHECK` constraint), and every wallet movement has a ledger row.
- **Row Level Security** is on and forced for every table, and access is revoked from Supabase's `anon` and `authenticated` roles. Even a leaked anon key can't read anything. The backend connects with its own database role.
- **Errors:** production never returns stack traces; 500s return a generic message plus the `requestId`.
- **Audit log:** admin sign-ins and failed 2FA codes, refresh-token reuse, password resets, account deletion, admin decisions, admin document views, and SOS.

## Real-time (WebSocket `/ws/chat`)

1. Connect, then send `{ "type": "chat:auth", "token": "<access token>" }` within 10 seconds.
   The server replies `chat:ready`.
2. `chat:join { bookingId }` → `chat:history`. Only that booking's passenger and driver can join.
3. `chat:send { bookingId, message, clientMsgId }` → everyone in the room gets `chat:message`.
   Resending the same `clientMsgId` is ignored, so retries are safe.
4. Server pushes: `trip:stage`, `ride:location` (ride participants only), `notification:new`,
   `chat:closed` (when a booking is cancelled), `chat:error`.

The socket's origin is checked, messages are capped at 16 KB, and a socket is closed within a
minute when its session is revoked.

## Data retention (runs hourly, or `npm run jobs:retention`)

| Data | Rule |
|---|---|
| Deleted account | Deletion is immediate in the app (signed out, hidden, rides and bookings cancelled). Personal data is purged after 30 days: name, phone, car and emergency contact are wiped, and documents and device tokens are deleted. Ride and booking rows stay, anonymised, for the other party's history. |
| Rejected driver documents | Deleted 30 days after the decision. |
| Approved driver documents | Kept while the driver is active, deleted after 365 days of inactivity. |
| Live GPS | Cleared 24 hours after the trip (kept if an SOS was raised). |
| Expired sessions, codes and rate-limit rows | Cleaned up. |

## Deployment (Cloud Run or Railway)

1. Create the Supabase project. In **Storage**, create a **private** bucket `driver-documents`.
2. Generate the secrets (commands are in `.env.example`) and set them as platform secrets:
   `AUTH_TOKEN_SECRET`, `OTP_HMAC_SECRET`, `DATA_ENCRYPTION_KEYS`, `DATABASE_URL`,
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, plus SMS and FCM keys.
3. Build and deploy the container: `docker build --build-arg VITE_GOOGLE_MAPS_API_KEY=… -t routemate .`
   The container runs as a non-root user on port 8080, applies migrations at start-up, and serves
   both the app and the API.
4. Create the two admins with 2FA:
   `ADMIN_PHONE=3001234567 ADMIN_NAME="…" ADMIN_PASSWORD='…' npm run admin:create`,
   then scan the printed `otpauth://` link with Google Authenticator or 1Password.
5. Optionally set `RUN_BACKGROUND_JOBS=false` and schedule `npm run jobs:retention` hourly
   (Cloud Scheduler) if you run more than one instance.

The server **will not start** in production if a secret is missing or too short, if demo
accounts are enabled, or if document storage is misconfigured.

## Android app (Capacitor) checklist for the frontend

- Build with `VITE_API_BASE_URL=https://<api host>`, and set `CORS_ORIGINS=native-app` on the server.
- At start-up call `setRefreshTokenStore({ get, set })` with Capacitor Secure Storage, before
  the first API call. Everything else (refresh, retry, envelope) is handled in `src/lib/api.ts`.
- Register the FCM token with `POST /api/devices` after sign-in, and remove it with
  `DELETE /api/devices` on sign-out.

## Open questions for the team

1. **Approved documents vs account deletion.** The answers say approved documents are kept
   "while active + 1 year", and also that a deleted account is purged within 30 days. The code
   follows the 30-day purge for deleted accounts (that is the stronger privacy promise and what
   the deletion screen tells the user). If the 1-year hold should also apply to deleted drivers,
   for example for police requests, change `deleteUserDocuments` in `retention.ts`.
2. **GPS deletion vs SOS evidence.** Live GPS is deleted 24 hours after the trip **unless an SOS
   was raised**. That trip's last location is kept for the safety team. Please confirm.
3. **Refunds while cash-only.** Wallet and online payments are off in production
   (`ENABLED_PAYMENT_METHODS=cash`). The wallet code (atomic payment and refund) is ready for
   when "Later" arrives, but no payment gateway (JazzCash, Easypaisa) is integrated yet.
4. **Phone verification at sign-up.** The code supports it (`REQUIRE_PHONE_VERIFICATION`), but
   it is off by default until the SMS aggregator account is live.
5. **`supabase/schema.sql` and `rls_policies.sql`** are the earlier Supabase-Auth design and are
   **not** used by this backend. See [`supabase/migrations/README.md`](../supabase/migrations/README.md).
