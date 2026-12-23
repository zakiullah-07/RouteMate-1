-- ============================================================================
-- Defence in depth: nobody except the backend's privileged connection may
-- touch these tables.
--
-- On Supabase, the public REST/Realtime APIs run as the `anon` and
-- `authenticated` roles. RLS is enabled with NO policies, so those roles see
-- nothing even if a key leaks; privileges are revoked as well. The backend
-- connects as the table owner (DATABASE_URL), which bypasses RLS.
-- On plain PostgreSQL (or tests) the role-specific part is skipped.
-- ============================================================================

DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'users', 'sessions', 'refresh_tokens', 'otp_challenges', 'rate_limits', 'documents',
    'rides', 'bookings', 'wallet_transactions', 'booking_messages', 'notifications',
    'device_tokens', 'complaints', 'safety_alerts', 'sms_outbox', 'audit_log'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM authenticated', t);
    END IF;
  END LOOP;
END
$$;

-- FORCE ROW LEVEL SECURITY also applies RLS to the table owner, so give the
-- role that ran this migration (the backend's role) an explicit allow-all
-- policy. Other roles still get nothing.
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'users', 'sessions', 'refresh_tokens', 'otp_challenges', 'rate_limits', 'documents',
    'rides', 'bookings', 'wallet_transactions', 'booking_messages', 'notifications',
    'device_tokens', 'complaints', 'safety_alerts', 'sms_outbox', 'audit_log'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS backend_full_access ON %I', t);
    EXECUTE format(
      'CREATE POLICY backend_full_access ON %I TO %I USING (true) WITH CHECK (true)',
      t, current_user
    );
  END LOOP;
END
$$;
