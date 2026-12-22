import type {
  Booking,
  BookingChatMessage,
  Complaint,
  ComplaintCategory,
  DriverDocKind,
  OnlinePaymentChannel,
  PaymentMethod,
  Ride,
  UserProfile,
} from '../src/types/routemate';

export type UserStatus = 'active' | 'deletion_pending' | 'disabled' | 'deleted';

/** Full server-side user row. Never send this to a client: use the views in ./views.ts. */
export interface UserRecord extends UserProfile {
  phone_e164: string | null;
  password_hash?: string;
  password_changed_at?: string;
  driver_decided_at?: string;
  mfa_enabled: boolean;
  mfa_secret_enc?: string;
  mfa_last_step?: number;
  status: UserStatus;
  deletion_requested_at?: string;
  last_active_at?: string;
  created_at: string;
}

export interface SessionRecord {
  id: string;
  user_id: string;
  platform: 'web' | 'mobile';
  mfa_verified: boolean;
  user_agent?: string;
  ip?: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at?: string;
  revoke_reason?: string;
}

export type OtpPurpose = 'verify_phone' | 'reset_password';

export interface OtpRecord {
  purpose: OtpPurpose;
  phone_e164: string;
  user_id: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
}

export interface DocumentRecord {
  id: string;
  owner_id: string;
  doc_kind: DriverDocKind;
  original_name: string;
  mime_type: string;
  storage_key: string;
  size_bytes: number;
  sha256: string;
  encryption_key_id: number;
  created_at: string;
}

export interface RideRecord extends Ride {
  completed_at?: string;
  created_at?: string;
}

export interface BookingRecord extends Booking {
  ride_pin: string;
  live_share_token: string;
  pin_attempts: number;
  cancelled_at?: string;
  cancelled_by?: string;
}

export type ChatMessageRecord = BookingChatMessage & { client_msg_id?: string };

export type ComplaintRecord = Complaint;
export type ComplaintStatus = Complaint['status'];
export type { ComplaintCategory };

export interface SafetyAlertRecord {
  id: string;
  booking_id: string;
  ride_id: string;
  triggered_by_user_id: string;
  triggered_by_name: string;
  route_summary: string;
  lat?: number;
  lng?: number;
  note?: string;
  resolved_at?: string;
  created_at: string;
}

export interface DeviceTokenRecord {
  token: string;
  user_id: string;
  platform: 'android' | 'ios' | 'web';
}

export interface AuditEntry {
  actor_id?: string;
  action: string;
  target_type?: string;
  target_id?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export interface BookSeatInput {
  bookingId: string;
  rideId: string;
  passengerId: string;
  pickupStop: string;
  pickupCoords?: { lat: number; lng: number };
  seats: number;
  method: PaymentMethod;
  channel?: OnlinePaymentChannel;
  reference?: string;
  ridePin: string;
  shareToken: string;
}

export type BookSeatResult =
  | { ok: true; booking: BookingRecord; ride: RideRecord; passengerBalance: number }
  | {
      ok: false;
      code: 'RIDE_NOT_FOUND' | 'RIDE_CLOSED' | 'CAR_FULL' | 'OWN_RIDE' | 'DUPLICATE_BOOKING' | 'INSUFFICIENT_FUNDS';
      available?: number;
      balance?: number;
      required?: number;
    };

export type CancelBookingResult =
  | { ok: true; booking: BookingRecord; ride: RideRecord | null; passengerBalance: number; refunded: boolean }
  | { ok: false; code: 'BOOKING_NOT_FOUND' | 'RIDE_COMPLETED' };
