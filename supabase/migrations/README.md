# Database migrations

These SQL files **are** the database schema. They run in name order, and each runs once:
the backend records applied files in the `schema_migrations` table.

- Applied automatically when the server starts (`DB_AUTO_MIGRATE=true`, the default), or
- by hand: `DATABASE_URL=… npm run db:migrate`.

| File | What it does |
|---|---|
| `0001_backend_core.sql` | All tables: users, sessions, refresh tokens, OTP codes, rate limits, documents, rides, bookings, wallet ledger, chat, notifications, device tokens, complaints, SOS alerts, SMS log (no message bodies), audit log. Includes constraints such as "available seats never below 0 or above total seats" and "wallet never negative", plus a unique index that stops double bookings. |
| `0002_lockdown_rls.sql` | Turns on and forces Row Level Security for every table, and removes access for Supabase's `anon` and `authenticated` roles. Only the backend's own database role can read or write. |

## Rules

- **Never edit a migration that has already run in production.** Add a new file
  (`0003_…sql`) instead.
- Each file runs inside a transaction, so a failing migration changes nothing.
- Keep them plain PostgreSQL. They also run on PGlite in development and tests.

## How this relates to `supabase/schema.sql` and `rls_policies.sql`

Those two files are the earlier design, in which the app talked to Supabase directly and used
Supabase Auth (`auth.users`). The agreed architecture is now **backend-only access**:

- The backend owns sign-in (phone + password, refresh tokens, admin 2FA). Supabase Auth is not used.
- The frontend never receives a Supabase key, so RLS is defence in depth, not the main control.
  `0002` denies everything to the client roles.
- IDs are text with a prefix (`user-…`, `ride-…`, `booking-…`) instead of `auth.users` UUIDs.

`schema.sql` and `rls_policies.sql` are left untouched for reference. They should not be run
against the production database together with these migrations. Once the team has reviewed this,
they can be deleted.

## Production database role

Connect the backend with a dedicated role rather than `postgres`, for example:

```sql
CREATE ROLE routemate_backend LOGIN PASSWORD '…' NOINHERIT;
GRANT USAGE, CREATE ON SCHEMA public TO routemate_backend;
-- run the migrations as routemate_backend so it owns the tables
```

Use the direct connection or the **session pooler** connection string from Supabase
(port 5432) as `DATABASE_URL`. SSL is on by default in production (`DATABASE_SSL`).
