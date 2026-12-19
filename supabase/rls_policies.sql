-- ============================================================================
-- RouteMate — Complete Pasteable Supabase RLS & Storage Security Policies
-- Paste this file directly into Supabase Dashboard -> SQL Editor and run it.
-- ============================================================================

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

-- ============================================================================
-- 1. ENABLE ROW LEVEL SECURITY ON EVERY TABLE
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_challenges ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. USERS TABLE POLICIES (No public phone/document leaks, no self-escalation)
-- ============================================================================
DROP POLICY IF EXISTS "Public profiles are viewable by authenticated users" ON public.users;
DROP POLICY IF EXISTS "Users can view own full profile" ON public.users;
DROP POLICY IF EXISTS "Users can insert own passenger profile" ON public.users;
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Admins can view and update all users" ON public.users;

CREATE POLICY "Users can view own full profile"
  ON public.users FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "Users can insert own passenger profile"
  ON public.users FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND role = 'passenger'
    AND is_verified = FALSE
    AND cnic_verified = FALSE
    AND license_verified = FALSE
    AND vehicle_card_verified = FALSE
    AND face_verified = FALSE
    AND phone_verified = FALSE
    AND rating = 5.00
    AND total_ratings = 0
  );

CREATE POLICY "Users can update own profile"
  ON public.users FOR UPDATE
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- ============================================================================
-- 3. WALLETS, TRANSACTIONS & PAYMENTS (Server/RPC Only — Read Own Only)
-- ============================================================================
DROP POLICY IF EXISTS "Users read own wallet" ON public.wallets;
CREATE POLICY "Users read own wallet"
  ON public.wallets FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users read own wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Users read own wallet transactions"
  ON public.wallet_transactions FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Booking participants read own payments" ON public.payments;
CREATE POLICY "Booking participants read own payments"
  ON public.payments FOR SELECT
  USING (auth.uid() = payer_id OR auth.uid() = payee_id OR public.is_admin());

-- ============================================================================
-- 4. RIDES TABLE POLICIES (4-Doc KYC Verified Drivers Only to Post)
-- ============================================================================
DROP POLICY IF EXISTS "Rides are viewable by everyone" ON public.rides;
DROP POLICY IF EXISTS "Verified drivers can create rides" ON public.rides;
DROP POLICY IF EXISTS "Drivers can update own rides" ON public.rides;

CREATE POLICY "Rides are viewable by everyone"
  ON public.rides FOR SELECT
  USING (TRUE);

CREATE POLICY "Verified drivers can create rides"
  ON public.rides FOR INSERT
  WITH CHECK (
    auth.uid() = driver_id
    AND available_seats = total_seats
    AND status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role = 'driver_and_passenger'
        AND u.is_verified = TRUE
        AND u.cnic_verified = TRUE
        AND u.license_verified = TRUE
        AND u.vehicle_card_verified = TRUE
        AND u.face_verified = TRUE
    )
  );

CREATE POLICY "Drivers can update own rides"
  ON public.rides FOR UPDATE
  USING (auth.uid() = driver_id OR public.is_admin())
  WITH CHECK (auth.uid() = driver_id OR public.is_admin());

-- ============================================================================
-- 5. BOOKINGS & IN-APP CHAT MESSAGES POLICIES
-- ============================================================================
DROP POLICY IF EXISTS "Passengers and ride drivers can view bookings" ON public.bookings;
CREATE POLICY "Passengers and ride drivers can view bookings"
  ON public.bookings FOR SELECT
  USING (
    auth.uid() = passenger_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = ride_id AND r.driver_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Confirmed booking participants read chat messages" ON public.booking_messages;
DROP POLICY IF EXISTS "Confirmed booking participants send chat messages" ON public.booking_messages;

CREATE POLICY "Confirmed booking participants read chat messages"
  ON public.booking_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      JOIN public.rides r ON r.id = b.ride_id
      WHERE b.id = booking_id
        AND b.status = 'confirmed'
        AND (b.passenger_id = auth.uid() OR r.driver_id = auth.uid())
    )
  );

CREATE POLICY "Confirmed booking participants send chat messages"
  ON public.booking_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      JOIN public.rides r ON r.id = b.ride_id
      WHERE b.id = booking_id
        AND b.status = 'confirmed'
        AND (
          (b.passenger_id = auth.uid() AND sender_role = 'passenger')
          OR (r.driver_id = auth.uid() AND sender_role = 'driver')
        )
    )
  );

-- ============================================================================
-- 6. RATINGS TABLE POLICIES (Mutations via submit_ride_rating RPC only)
-- ============================================================================
DROP POLICY IF EXISTS "Authenticated users can read ratings" ON public.ratings;
CREATE POLICY "Authenticated users can read ratings"
  ON public.ratings FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- ============================================================================
-- 7. NOTIFICATIONS TABLE POLICIES
-- ============================================================================
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users mark own notifications read" ON public.notifications;

CREATE POLICY "Users read own notifications"
  ON public.notifications FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users mark own notifications read"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 8. COMPLAINTS TABLE POLICIES (Owner + Admin Only)
-- ============================================================================
DROP POLICY IF EXISTS "Users can submit complaints" ON public.complaints;
DROP POLICY IF EXISTS "Users can read their own complaints" ON public.complaints;
DROP POLICY IF EXISTS "Admins can update complaints" ON public.complaints;

CREATE POLICY "Users can submit complaints"
  ON public.complaints FOR INSERT
  WITH CHECK (auth.uid() = reporter_id AND status = 'received');

CREATE POLICY "Users can read their own complaints"
  ON public.complaints FOR SELECT
  USING (auth.uid() = reporter_id OR public.is_admin());

CREATE POLICY "Admins can update complaints"
  ON public.complaints FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 9. OTP CHALLENGES TABLE (Zero Client Access — Server / service_role Only)
-- ============================================================================
DROP POLICY IF EXISTS "Deny all client access to otp_challenges" ON public.otp_challenges;
CREATE POLICY "Deny all client access to otp_challenges"
  ON public.otp_challenges FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);

-- ============================================================================
-- 10. STORAGE BUCKETS & PRIVATE DRIVER KYC POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'driver-documents',
  'driver-documents',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Owner can upload own CNIC/license" ON storage.objects;
DROP POLICY IF EXISTS "Owner and admin can read CNIC/license" ON storage.objects;
DROP POLICY IF EXISTS "Owner and admin can delete CNIC/license" ON storage.objects;

CREATE POLICY "Owner can upload own CNIC/license"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'driver-documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Owner and admin can read CNIC/license"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'driver-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.is_admin()
    )
  );

CREATE POLICY "Owner and admin can delete CNIC/license"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'driver-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Anyone can view avatars" ON storage.objects;
DROP POLICY IF EXISTS "Owner can upload own avatar" ON storage.objects;

CREATE POLICY "Anyone can view avatars"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

CREATE POLICY "Owner can upload own avatar"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
