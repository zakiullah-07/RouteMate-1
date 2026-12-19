-- ============================================================================
-- RouteMate — Hardened Supabase / PostgreSQL Schema & Server-Side RPCs
-- Tailored for Inter-City & Intra-City Carpooling in Pakistan
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. USERS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone_whatsapp TEXT NOT NULL UNIQUE, -- Normalized +92XXXXXXXXXX format
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  avatar_url TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  org_badge TEXT,
  role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'driver_and_passenger', 'admin')),
  driver_verification_status TEXT NOT NULL DEFAULT 'none'
    CHECK (driver_verification_status IN ('none', 'pending', 'approved', 'rejected')),
  car_model TEXT,
  car_color TEXT,
  plate_number TEXT,
  cnic_doc_path TEXT,         -- Private storage path inside driver-documents bucket: <uid>/cnic-...
  license_doc_path TEXT,      -- Private storage path inside driver-documents bucket: <uid>/license-...
  vehicle_card_doc_path TEXT, -- Private storage path inside driver-documents bucket: <uid>/vehicle_card-...
  face_selfie_doc_path TEXT,  -- Private storage path inside driver-documents bucket: <uid>/face_selfie-...
  cnic_verified BOOLEAN NOT NULL DEFAULT FALSE,
  license_verified BOOLEAN NOT NULL DEFAULT FALSE,
  vehicle_card_verified BOOLEAN NOT NULL DEFAULT FALSE,
  face_verified BOOLEAN NOT NULL DEFAULT FALSE,
  terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  terms_version TEXT NOT NULL DEFAULT '2026.1',
  rating NUMERIC(3, 2) NOT NULL DEFAULT 5.00 CHECK (rating >= 1.00 AND rating <= 5.00),
  total_ratings INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON public.users (phone_whatsapp);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Prevent non-admin / non-service-role updates to privileged columns
CREATE OR REPLACE FUNCTION public.guard_user_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
    OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.cnic_verified IS DISTINCT FROM OLD.cnic_verified
    OR NEW.license_verified IS DISTINCT FROM OLD.license_verified
    OR NEW.vehicle_card_verified IS DISTINCT FROM OLD.vehicle_card_verified
    OR NEW.face_verified IS DISTINCT FROM OLD.face_verified
    OR NEW.phone_verified IS DISTINCT FROM OLD.phone_verified
    OR NEW.driver_verification_status IS DISTINCT FROM OLD.driver_verification_status
    OR NEW.rating IS DISTINCT FROM OLD.rating
    OR NEW.total_ratings IS DISTINCT FROM OLD.total_ratings THEN
    RAISE EXCEPTION 'Privileged account fields cannot be modified by the client.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_privileged_columns ON public.users;
CREATE TRIGGER trg_guard_user_privileged_columns
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privileged_columns();

-- ----------------------------------------------------------------------------
-- 2. WALLETS, WALLET TRANSACTIONS & PAYMENTS TABLES (Server-Updated Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallets (
  user_id UUID PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  balance_pkr INTEGER NOT NULL DEFAULT 0 CHECK (balance_pkr >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  booking_id UUID,
  amount_pkr INTEGER NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('topup', 'booking_debit', 'ride_credit', 'refund')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE,
  payer_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  payee_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  amount_pkr INTEGER NOT NULL CHECK (amount_pkr > 0),
  method TEXT NOT NULL CHECK (method IN ('online', 'cash', 'wallet')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
  provider_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. RIDES TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  ride_type TEXT NOT NULL CHECK (ride_type IN ('inter_city', 'intra_city')),
  start_location TEXT NOT NULL,
  destination TEXT NOT NULL,
  waypoints JSONB NOT NULL DEFAULT '[]'::jsonb,
  ride_date DATE NOT NULL DEFAULT CURRENT_DATE,
  departure_time TEXT NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  total_seats INTEGER NOT NULL CHECK (total_seats BETWEEN 1 AND 4),
  available_seats INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
  fare_per_seat INTEGER NOT NULL CHECK (fare_per_seat >= 50 AND fare_per_seat <= 50000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'full', 'completed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rides_search
  ON public.rides (ride_type, status, ride_date, start_location, destination);
CREATE INDEX IF NOT EXISTS idx_rides_driver ON public.rides (driver_id);

-- ----------------------------------------------------------------------------
-- 4. BOOKINGS TABLE & CONFIRMED BOOKING IN-APP CHAT MESSAGES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES public.rides (id) ON DELETE CASCADE,
  passenger_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  pickup_stop TEXT NOT NULL,
  seats_booked INTEGER NOT NULL DEFAULT 1 CHECK (seats_booked BETWEEN 1 AND 4),
  fare_at_booking INTEGER NOT NULL CHECK (fare_at_booking > 0),
  total_fare_pkr INTEGER NOT NULL CHECK (total_fare_pkr > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('online', 'cash', 'wallet')),
  payment_channel TEXT CHECK (payment_channel IN ('jazzcash', 'easypaisa', 'bank_raast')),
  payment_reference TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'refunded')),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_ride ON public.bookings (ride_id);
CREATE INDEX IF NOT EXISTS idx_bookings_passenger ON public.bookings (passenger_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_booking
  ON public.bookings (ride_id, passenger_id)
  WHERE status = 'confirmed';

CREATE TABLE IF NOT EXISTS public.booking_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('driver', 'passenger')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 800),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_messages_booking
  ON public.booking_messages (booking_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.guard_ride_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_confirmed_count INTEGER;
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    RAISE EXCEPTION 'Ride owner cannot be changed.';
  END IF;

  IF NEW.available_seats IS DISTINCT FROM OLD.available_seats THEN
    RAISE EXCEPTION 'available_seats can only be updated by booking RPCs.';
  END IF;

  SELECT COUNT(*) INTO v_confirmed_count
  FROM public.bookings
  WHERE ride_id = OLD.id AND status = 'confirmed';

  IF v_confirmed_count > 0 AND (
    NEW.fare_per_seat IS DISTINCT FROM OLD.fare_per_seat
    OR NEW.total_seats IS DISTINCT FROM OLD.total_seats
  ) THEN
    RAISE EXCEPTION 'Fare and seat count cannot be modified after passengers have booked.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_ride_immutable_fields ON public.rides;
CREATE TRIGGER trg_guard_ride_immutable_fields
  BEFORE UPDATE ON public.rides
  FOR EACH ROW EXECUTE FUNCTION public.guard_ride_immutable_fields();

-- ----------------------------------------------------------------------------
-- 5. RATINGS TABLE (Only completed rides, one review per ride/booking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings (id) ON DELETE CASCADE,
  ride_id UUID NOT NULL REFERENCES public.rides (id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ride_id, reviewer_id)
);

-- ----------------------------------------------------------------------------
-- 6. NOTIFICATIONS, COMPLAINTS & OTP CHALLENGES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  ride_id UUID REFERENCES public.rides (id) ON DELETE SET NULL,
  booking_id UUID REFERENCES public.bookings (id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (
    type IN ('booking_confirmed', 'sms_booking_alert', 'car_full', 'ride_reminder', 'booking_cancelled', 'complaint_received', 'verification_update')
  ),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT NOT NULL UNIQUE,
  reporter_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  reporter_name TEXT NOT NULL,
  reporter_phone TEXT NOT NULL,
  ride_id UUID REFERENCES public.rides (id) ON DELETE SET NULL,
  driver_name TEXT,
  driver_plate TEXT,
  route_summary TEXT,
  category TEXT NOT NULL CHECK (
    category IN ('fare_overcharge', 'driver_behavior', 'route_issue', 'safety_concern', 'other')
  ),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'under_review', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  phone_normalized TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. SERVER-SIDE ATOMIC RPCs (All derive caller via auth.uid())
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_ride_seat(
  p_ride_id UUID,
  p_pickup_stop TEXT,
  p_seats_booked INTEGER DEFAULT 1,
  p_payment_method TEXT DEFAULT 'cash'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_passenger_id UUID := auth.uid();
  v_ride public.rides%ROWTYPE;
  v_passenger public.users%ROWTYPE;
  v_booking_id UUID;
  v_new_available INTEGER;
  v_new_status TEXT;
  v_total_fare INTEGER;
  v_payment_status TEXT := 'pending';
  v_wallet_balance INTEGER;
BEGIN
  IF v_passenger_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_seats_booked IS NULL OR p_seats_booked < 1 OR p_seats_booked > 4 THEN
    RAISE EXCEPTION 'Seats booked must be between 1 and 4.';
  END IF;

  IF p_payment_method NOT IN ('online', 'cash', 'wallet') THEN
    RAISE EXCEPTION 'Invalid payment method.';
  END IF;

  SELECT * INTO v_ride FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ride not found.';
  END IF;

  IF v_ride.driver_id = v_passenger_id THEN
    RAISE EXCEPTION 'Drivers cannot book a seat on their own ride.';
  END IF;

  IF v_ride.status <> 'active' OR v_ride.available_seats <= 0 THEN
    RAISE EXCEPTION 'Car Full: No seats remaining on this ride.';
  END IF;

  IF v_ride.available_seats < p_seats_booked THEN
    RAISE EXCEPTION 'Only % seat(s) left on this ride.', v_ride.available_seats;
  END IF;

  SELECT * INTO v_passenger FROM public.users WHERE id = v_passenger_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Passenger profile not found.';
  END IF;

  v_total_fare := v_ride.fare_per_seat * p_seats_booked;

  IF p_payment_method = 'wallet' THEN
    SELECT balance_pkr INTO v_wallet_balance
    FROM public.wallets WHERE user_id = v_passenger_id FOR UPDATE;

    IF v_wallet_balance IS NULL OR v_wallet_balance < v_total_fare THEN
      RAISE EXCEPTION 'Insufficient wallet balance.';
    END IF;

    UPDATE public.wallets SET balance_pkr = balance_pkr - v_total_fare, updated_at = NOW()
    WHERE user_id = v_passenger_id;

    INSERT INTO public.wallets (user_id, balance_pkr) VALUES (v_ride.driver_id, v_total_fare)
    ON CONFLICT (user_id) DO UPDATE
      SET balance_pkr = public.wallets.balance_pkr + v_total_fare, updated_at = NOW();

    v_payment_status := 'paid';
  END IF;

  INSERT INTO public.bookings (
    ride_id, passenger_id, pickup_stop, seats_booked,
    fare_at_booking, total_fare_pkr, payment_method, payment_status, status
  )
  VALUES (
    p_ride_id, v_passenger_id, p_pickup_stop, p_seats_booked,
    v_ride.fare_per_seat, v_total_fare, p_payment_method, v_payment_status, 'confirmed'
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.payments (booking_id, payer_id, payee_id, amount_pkr, method, status)
  VALUES (v_booking_id, v_passenger_id, v_ride.driver_id, v_total_fare, p_payment_method, v_payment_status);

  IF p_payment_method = 'wallet' THEN
    INSERT INTO public.wallet_transactions (user_id, booking_id, amount_pkr, tx_type)
    VALUES
      (v_passenger_id, v_booking_id, -v_total_fare, 'booking_debit'),
      (v_ride.driver_id, v_booking_id, v_total_fare, 'ride_credit');
  END IF;

  v_new_available := v_ride.available_seats - p_seats_booked;
  v_new_status := CASE WHEN v_new_available = 0 THEN 'full' ELSE v_ride.status END;

  UPDATE public.rides
  SET available_seats = v_new_available,
      status = v_new_status
  WHERE id = p_ride_id;

  INSERT INTO public.notifications (user_id, ride_id, booking_id, type, title, message)
  VALUES (
    v_ride.driver_id,
    p_ride_id,
    v_booking_id,
    'sms_booking_alert',
    'Seat Confirmed',
    format('%s confirmed %s seat(s) from %s. Mobile: %s',
      v_passenger.full_name, p_seats_booked, p_pickup_stop, v_passenger.phone_whatsapp)
  );

  IF v_new_available = 0 THEN
    INSERT INTO public.notifications (user_id, ride_id, type, title, message)
    VALUES (
      v_ride.driver_id,
      p_ride_id,
      'car_full',
      'Car Full!',
      format('All %s seats on your %s -> %s ride at %s are now booked.',
        v_ride.total_seats, v_ride.start_location, v_ride.destination, v_ride.departure_time)
    );
  END IF;

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'ride_id', p_ride_id,
    'available_seats', v_new_available,
    'ride_status', v_new_status,
    'total_fare_pkr', v_total_fare,
    'payment_status', v_payment_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_ride_booking(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_passenger_id UUID := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_ride public.rides%ROWTYPE;
  v_restored_seats INTEGER;
BEGIN
  IF v_passenger_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id AND passenger_id = v_passenger_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.';
  END IF;
  IF v_booking.status = 'cancelled' THEN
    RAISE EXCEPTION 'Booking is already cancelled.';
  END IF;

  SELECT * INTO v_ride FROM public.rides WHERE id = v_booking.ride_id FOR UPDATE;
  IF v_ride.status = 'completed' THEN
    RAISE EXCEPTION 'Completed rides cannot be cancelled.';
  END IF;

  IF v_booking.payment_method = 'wallet' AND v_booking.payment_status = 'paid' THEN
    UPDATE public.wallets SET balance_pkr = balance_pkr + v_booking.total_fare_pkr, updated_at = NOW()
    WHERE user_id = v_passenger_id;

    UPDATE public.wallets SET balance_pkr = GREATEST(0, balance_pkr - v_booking.total_fare_pkr), updated_at = NOW()
    WHERE user_id = v_ride.driver_id;

    UPDATE public.payments SET status = 'refunded' WHERE booking_id = p_booking_id;
    INSERT INTO public.wallet_transactions (user_id, booking_id, amount_pkr, tx_type)
    VALUES (v_passenger_id, p_booking_id, v_booking.total_fare_pkr, 'refund');
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      payment_status = CASE WHEN v_booking.payment_status = 'paid' THEN 'refunded' ELSE v_booking.payment_status END
  WHERE id = p_booking_id;

  v_restored_seats := LEAST(v_ride.total_seats, v_ride.available_seats + v_booking.seats_booked);

  UPDATE public.rides
  SET available_seats = v_restored_seats,
      status = CASE WHEN v_ride.status = 'full' AND v_restored_seats > 0 THEN 'active' ELSE v_ride.status END
  WHERE id = v_ride.id;

  RETURN jsonb_build_object(
    'booking_id', p_booking_id,
    'available_seats', v_restored_seats
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_ride_rating(
  p_booking_id UUID,
  p_stars INTEGER,
  p_comment TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_ride public.rides%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_stars IS NULL OR p_stars < 1 OR p_stars > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5 stars.';
  END IF;

  SELECT * INTO v_booking FROM public.bookings
  WHERE id = p_booking_id AND passenger_id = v_uid AND status = 'confirmed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Confirmed booking not found.';
  END IF;

  SELECT * INTO v_ride FROM public.rides WHERE id = v_booking.ride_id;
  IF NOT FOUND OR v_ride.status <> 'completed' THEN
    RAISE EXCEPTION 'Reviews are only allowed after the ride is completed.';
  END IF;

  INSERT INTO public.ratings (booking_id, ride_id, reviewer_id, driver_id, stars, comment)
  VALUES (p_booking_id, v_ride.id, v_uid, v_ride.driver_id, p_stars, p_comment);

  UPDATE public.users
  SET rating = ROUND(((rating * total_ratings) + p_stars)::numeric / (total_ratings + 1), 2),
      total_ratings = total_ratings + 1
  WHERE id = v_ride.driver_id;

  RETURN jsonb_build_object('success', TRUE, 'booking_id', p_booking_id, 'stars', p_stars);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_ride_drivers(p_driver_ids UUID[])
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  avatar_url TEXT,
  is_verified BOOLEAN,
  org_badge TEXT,
  role TEXT,
  car_model TEXT,
  car_color TEXT,
  plate_number TEXT,
  rating NUMERIC,
  total_ratings INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id, u.full_name, u.avatar_url, u.is_verified, u.org_badge,
    u.role, u.car_model, u.car_color, u.plate_number, u.rating, u.total_ratings
  FROM public.users u
  WHERE u.id = ANY(p_driver_ids);
$$;

CREATE OR REPLACE FUNCTION public.get_confirmed_booking_contact(p_booking_id UUID)
RETURNS TABLE (
  booking_id UUID,
  driver_phone TEXT,
  passenger_phone TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  RETURN QUERY
  SELECT b.id, d.phone_whatsapp, p.phone_whatsapp
  FROM public.bookings b
  JOIN public.rides r ON r.id = b.ride_id
  JOIN public.users d ON d.id = r.driver_id
  JOIN public.users p ON p.id = b.passenger_id
  WHERE b.id = p_booking_id
    AND b.status = 'confirmed'
    AND (b.passenger_id = v_uid OR r.driver_id = v_uid);
END;
$$;
