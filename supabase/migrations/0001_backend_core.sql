-- ============================================================================
-- RouteMate backend schema (v1)
--
-- The Node backend is the ONLY client of this database (agreed in the
-- requirements: "the app talks to the database only through the backend").
-- The backend connects with a privileged role via DATABASE_URL; Row Level
-- Security in 0002 denies everything to Supabase's public `anon` and
-- `authenticated` roles as a second line of defence.
--
-- IDs are application-generated text ("user-<uuid>", "ride-<uuid>", ...) so
-- they stay compatible with the existing frontend.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Users
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 80),
  -- Normalised +92XXXXXXXXXX. NULL only after an account has been purged.
  phone_e164 TEXT UNIQUE CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+92[0-9]{10}$'),
  phone_display TEXT NOT NULL,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash TEXT,
  password_changed_at TIMESTAMPTZ,
  avatar_url TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  org_badge TEXT,
  role TEXT NOT NULL DEFAULT 'passenger'
    CHECK (role IN ('passenger', 'driver_and_passenger', 'admin')),
  driver_verification_status TEXT NOT NULL DEFAULT 'none'
    CHECK (driver_verification_status IN ('none', 'pending', 'approved', 'rejected')),
  driver_decided_at TIMESTAMPTZ,
  car_model TEXT,
  car_color TEXT,
  plate_number TEXT,
  cnic_doc_id TEXT,
  license_doc_id TEXT,
  vehicle_card_doc_id TEXT,
  face_selfie_doc_id TEXT,
  cnic_file_name TEXT,
  license_file_name TEXT,
  vehicle_card_file_name TEXT,
  face_selfie_file_name TEXT,
  cnic_verified BOOLEAN NOT NULL DEFAULT FALSE,
  license_verified BOOLEAN NOT NULL DEFAULT FALSE,
  vehicle_card_verified BOOLEAN NOT NULL DEFAULT FALSE,
  face_verified BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  terms_accepted_at TIMESTAMPTZ,
  terms_version TEXT,
  wallet_balance_pkr INTEGER NOT NULL DEFAULT 0 CHECK (wallet_balance_pkr >= 0),
  rating NUMERIC(3, 2) NOT NULL DEFAULT 5.00 CHECK (rating >= 1.00 AND rating <= 5.00),
  total_ratings INTEGER NOT NULL DEFAULT 0 CHECK (total_ratings >= 0),
  -- Admin two-factor authentication (TOTP). Secret is AES-256-GCM encrypted by the backend.
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_enc TEXT,
  mfa_last_step INTEGER,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deletion_pending', 'disabled', 'deleted')),
  deletion_requested_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_driver_status ON users (driver_verification_status);
CREATE INDEX IF NOT EXISTS idx_users_status ON users (status, deletion_requested_at);

-- ----------------------------------------------------------------------------
-- Sessions & rotating refresh tokens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'mobile')),
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  user_agent TEXT,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

-- Only SHA-256 hashes of refresh tokens are stored. A used token that is
-- presented again (outside a short race window) revokes the whole session.
CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session ON refresh_tokens (session_id);

-- ----------------------------------------------------------------------------
-- One-time SMS codes (phone verification, password reset) & rate limits
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_challenges (
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_phone', 'reset_password')),
  phone_e164 TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (purpose, phone_e164)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);

-- ----------------------------------------------------------------------------
-- Private driver KYC documents (file bytes live encrypted in blob storage)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  doc_kind TEXT NOT NULL CHECK (doc_kind IN ('cnic', 'license', 'vehicle_card', 'face_selfie')),
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  encryption_key_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents (owner_id);

-- ----------------------------------------------------------------------------
-- Rides
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rides (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL REFERENCES users (id),
  ride_type TEXT NOT NULL CHECK (ride_type IN ('inter_city', 'intra_city')),
  start_location TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_coords JSONB,
  dest_coords JSONB,
  waypoints JSONB NOT NULL DEFAULT '[]'::jsonb,
  ride_date DATE NOT NULL,
  departure_time TEXT NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  total_seats INTEGER NOT NULL CHECK (total_seats BETWEEN 1 AND 4),
  available_seats INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
  fare_per_seat INTEGER NOT NULL CHECK (fare_per_seat BETWEEN 50 AND 50000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'full', 'completed', 'cancelled')),
  trip_stage TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (trip_stage IN ('scheduled', 'driver_on_way', 'driver_arrived', 'in_progress', 'completed')),
  stage_updated_at TIMESTAMPTZ,
  live_driver_location JSONB,
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rides_search ON rides (status, ride_date, ride_type);
CREATE INDEX IF NOT EXISTS idx_rides_driver ON rides (driver_id);

-- ----------------------------------------------------------------------------
-- Bookings, payments ledger, chat, ratings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides (id),
  passenger_id TEXT NOT NULL REFERENCES users (id),
  pickup_stop TEXT NOT NULL,
  pickup_coords JSONB,
  seats_booked INTEGER NOT NULL CHECK (seats_booked BETWEEN 1 AND 4),
  fare_at_booking INTEGER NOT NULL CHECK (fare_at_booking > 0),
  total_fare_pkr INTEGER NOT NULL CHECK (total_fare_pkr > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('online', 'cash', 'wallet')),
  payment_channel TEXT CHECK (payment_channel IN ('jazzcash', 'easypaisa', 'bank_raast')),
  payment_reference TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'refunded')),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  ride_pin TEXT NOT NULL,
  pin_verified_at TIMESTAMPTZ,
  pin_attempts INTEGER NOT NULL DEFAULT 0,
  live_share_token TEXT NOT NULL UNIQUE,
  sms_dispatch_status TEXT,
  rating_submitted INTEGER CHECK (rating_submitted BETWEEN 1 AND 5),
  rating_comment TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_ride ON bookings (ride_id);
CREATE INDEX IF NOT EXISTS idx_bookings_passenger ON bookings (passenger_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_one_active_per_ride
  ON bookings (ride_id, passenger_id) WHERE status = 'confirmed';

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  booking_id TEXT REFERENCES bookings (id),
  amount_pkr INTEGER NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('topup', 'booking_debit', 'ride_credit', 'refund', 'refund_debit')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS booking_messages (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('driver', 'passenger')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 800),
  client_msg_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_messages_booking ON booking_messages (booking_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_messages_dedupe
  ON booking_messages (booking_id, sender_id, client_msg_id) WHERE client_msg_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- Notifications, push devices, complaints, safety, SMS log, audit log
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  ride_id TEXT,
  booking_id TEXT,
  type TEXT NOT NULL CHECK (type IN (
    'booking_confirmed', 'sms_booking_alert', 'car_full', 'ride_reminder', 'booking_cancelled',
    'complaint_received', 'verification_update', 'trip_stage', 'sos_alert'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  sms_preview TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS device_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens (user_id);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  ticket_code TEXT NOT NULL UNIQUE,
  reporter_id TEXT NOT NULL REFERENCES users (id),
  reporter_name TEXT NOT NULL,
  reporter_phone TEXT NOT NULL,
  ride_id TEXT,
  driver_name TEXT,
  driver_plate TEXT,
  route_summary TEXT,
  category TEXT NOT NULL CHECK (category IN ('fare_overcharge', 'driver_behavior', 'route_issue', 'safety_concern', 'other')),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'under_review', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaints_reporter ON complaints (reporter_id);

CREATE TABLE IF NOT EXISTS safety_alerts (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings (id),
  ride_id TEXT NOT NULL REFERENCES rides (id),
  triggered_by_user_id TEXT NOT NULL REFERENCES users (id),
  triggered_by_name TEXT NOT NULL,
  route_summary TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  note TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_safety_alerts_ride ON safety_alerts (ride_id);

-- Delivery log only: message bodies are NOT stored (they contain phone numbers).
CREATE TABLE IF NOT EXISTS sms_outbox (
  id TEXT PRIMARY KEY,
  recipient_user_id TEXT,
  purpose TEXT NOT NULL,
  channel TEXT NOT NULL,
  delivered BOOLEAN NOT NULL,
  booking_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);
