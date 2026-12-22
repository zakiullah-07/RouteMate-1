import crypto from 'crypto';
import type { AppNotification, GeoPoint, LiveDriverLocation, RouteStop } from '../../src/types/routemate';
import type {
  AuditEntry,
  BookSeatInput,
  BookSeatResult,
  BookingRecord,
  CancelBookingResult,
  ChatMessageRecord,
  ComplaintRecord,
  ComplaintStatus,
  DeviceTokenRecord,
  DocumentRecord,
  OtpPurpose,
  OtpRecord,
  RideRecord,
  SafetyAlertRecord,
  SessionRecord,
  UserRecord,
} from '../domain';
import type { Db } from './client';

type Row = Record<string, unknown>;

const iso = (v: unknown): string | undefined => {
  if (v === null || v === undefined) return undefined;
  if (v instanceof Date) return v.toISOString();
  return new Date(String(v)).toISOString();
};
const opt = <T>(v: unknown): T | undefined => (v === null || v === undefined ? undefined : (v as T));
const json = <T>(v: unknown): T | undefined => {
  if (v === null || v === undefined) return undefined;
  return (typeof v === 'string' ? JSON.parse(v) : v) as T;
};
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------
function mapUser(r: Row): UserRecord {
  return {
    id: r.id as string,
    full_name: r.full_name as string,
    phone_whatsapp: r.phone_display as string,
    phone_e164: (r.phone_e164 as string | null) ?? null,
    phone_verified: Boolean(r.phone_verified),
    password_hash: opt(r.password_hash),
    password_changed_at: iso(r.password_changed_at),
    avatar_url: opt(r.avatar_url),
    is_verified: Boolean(r.is_verified),
    org_badge: opt(r.org_badge),
    role: r.role as UserRecord['role'],
    driver_verification_status: r.driver_verification_status as UserRecord['driver_verification_status'],
    driver_decided_at: iso(r.driver_decided_at),
    car_model: opt(r.car_model),
    car_color: opt(r.car_color),
    plate_number: opt(r.plate_number),
    cnic_doc_id: opt(r.cnic_doc_id),
    license_doc_id: opt(r.license_doc_id),
    vehicle_card_doc_id: opt(r.vehicle_card_doc_id),
    face_selfie_doc_id: opt(r.face_selfie_doc_id),
    cnic_file_name: opt(r.cnic_file_name),
    license_file_name: opt(r.license_file_name),
    vehicle_card_file_name: opt(r.vehicle_card_file_name),
    face_selfie_file_name: opt(r.face_selfie_file_name),
    cnic_verified: Boolean(r.cnic_verified),
    license_verified: Boolean(r.license_verified),
    vehicle_card_verified: Boolean(r.vehicle_card_verified),
    face_verified: Boolean(r.face_verified),
    emergency_contact_name: opt(r.emergency_contact_name),
    emergency_contact_phone: opt(r.emergency_contact_phone),
    terms_accepted_at: iso(r.terms_accepted_at),
    terms_version: opt(r.terms_version),
    wallet_balance_pkr: Number(r.wallet_balance_pkr ?? 0),
    rating: Number(r.rating ?? 5),
    total_ratings: Number(r.total_ratings ?? 0),
    mfa_enabled: Boolean(r.mfa_enabled),
    mfa_secret_enc: opt(r.mfa_secret_enc),
    mfa_last_step: r.mfa_last_step === null || r.mfa_last_step === undefined ? undefined : Number(r.mfa_last_step),
    status: r.status as UserRecord['status'],
    deletion_requested_at: iso(r.deletion_requested_at),
    last_active_at: iso(r.last_active_at),
    created_at: iso(r.created_at)!,
  };
}

// Record field -> column. Only these can be written through updateUser().
const USER_COLUMNS: Record<string, string> = {
  full_name: 'full_name',
  phone_whatsapp: 'phone_display',
  phone_e164: 'phone_e164',
  phone_verified: 'phone_verified',
  password_hash: 'password_hash',
  password_changed_at: 'password_changed_at',
  avatar_url: 'avatar_url',
  is_verified: 'is_verified',
  org_badge: 'org_badge',
  role: 'role',
  driver_verification_status: 'driver_verification_status',
  driver_decided_at: 'driver_decided_at',
  car_model: 'car_model',
  car_color: 'car_color',
  plate_number: 'plate_number',
  cnic_doc_id: 'cnic_doc_id',
  license_doc_id: 'license_doc_id',
  vehicle_card_doc_id: 'vehicle_card_doc_id',
  face_selfie_doc_id: 'face_selfie_doc_id',
  cnic_file_name: 'cnic_file_name',
  license_file_name: 'license_file_name',
  vehicle_card_file_name: 'vehicle_card_file_name',
  face_selfie_file_name: 'face_selfie_file_name',
  cnic_verified: 'cnic_verified',
  license_verified: 'license_verified',
  vehicle_card_verified: 'vehicle_card_verified',
  face_verified: 'face_verified',
  emergency_contact_name: 'emergency_contact_name',
  emergency_contact_phone: 'emergency_contact_phone',
  terms_accepted_at: 'terms_accepted_at',
  terms_version: 'terms_version',
  wallet_balance_pkr: 'wallet_balance_pkr',
  rating: 'rating',
  total_ratings: 'total_ratings',
  mfa_enabled: 'mfa_enabled',
  mfa_secret_enc: 'mfa_secret_enc',
  mfa_last_step: 'mfa_last_step',
  status: 'status',
  deletion_requested_at: 'deletion_requested_at',
  last_active_at: 'last_active_at',
};

const RIDE_SELECT = `
  id, driver_id, ride_type, start_location, destination, start_coords, dest_coords, waypoints,
  to_char(ride_date, 'YYYY-MM-DD') AS ride_date, departure_time, is_recurring, total_seats,
  available_seats, fare_per_seat, status, trip_stage, stage_updated_at, live_driver_location,
  completed_at, notes, created_at`;

function mapRide(r: Row): RideRecord {
  return {
    id: r.id as string,
    driver_id: r.driver_id as string,
    ride_type: r.ride_type as RideRecord['ride_type'],
    start_location: r.start_location as string,
    destination: r.destination as string,
    start_coords: json<GeoPoint>(r.start_coords),
    dest_coords: json<GeoPoint>(r.dest_coords),
    waypoints: json<RouteStop[]>(r.waypoints) ?? [],
    ride_date: r.ride_date as string,
    departure_time: r.departure_time as string,
    is_recurring: Boolean(r.is_recurring),
    total_seats: Number(r.total_seats),
    available_seats: Number(r.available_seats),
    fare_per_seat: Number(r.fare_per_seat),
    status: r.status as RideRecord['status'],
    trip_stage: r.trip_stage as RideRecord['trip_stage'],
    stage_updated_at: iso(r.stage_updated_at),
    live_driver_location: json<LiveDriverLocation>(r.live_driver_location),
    completed_at: iso(r.completed_at),
    notes: opt(r.notes),
    created_at: iso(r.created_at),
  };
}

const RIDE_COLUMNS: Record<string, { col: string; json?: boolean }> = {
  notes: { col: 'notes' },
  fare_per_seat: { col: 'fare_per_seat' },
  total_seats: { col: 'total_seats' },
  available_seats: { col: 'available_seats' },
  status: { col: 'status' },
  trip_stage: { col: 'trip_stage' },
  stage_updated_at: { col: 'stage_updated_at' },
  live_driver_location: { col: 'live_driver_location', json: true },
  completed_at: { col: 'completed_at' },
};

function mapBooking(r: Row): BookingRecord {
  return {
    id: r.id as string,
    ride_id: r.ride_id as string,
    passenger_id: r.passenger_id as string,
    pickup_stop: r.pickup_stop as string,
    pickup_coords: json<GeoPoint>(r.pickup_coords),
    seats_booked: Number(r.seats_booked),
    fare_at_booking: Number(r.fare_at_booking),
    total_fare_pkr: Number(r.total_fare_pkr),
    payment_method: r.payment_method as BookingRecord['payment_method'],
    payment_channel: opt(r.payment_channel),
    payment_reference: opt(r.payment_reference),
    payment_status: r.payment_status as BookingRecord['payment_status'],
    status: r.status as BookingRecord['status'],
    created_at: iso(r.created_at)!,
    ride_pin: r.ride_pin as string,
    pin_verified_at: iso(r.pin_verified_at),
    pin_attempts: Number(r.pin_attempts ?? 0),
    live_share_token: r.live_share_token as string,
    sms_dispatch_status: opt(r.sms_dispatch_status),
    rating_submitted:
      r.rating_submitted === null || r.rating_submitted === undefined ? undefined : Number(r.rating_submitted),
    rating_comment: opt(r.rating_comment),
    cancelled_at: iso(r.cancelled_at),
    cancelled_by: opt(r.cancelled_by),
  };
}

const BOOKING_COLUMNS: Record<string, string> = {
  pin_verified_at: 'pin_verified_at',
  pin_attempts: 'pin_attempts',
  sms_dispatch_status: 'sms_dispatch_status',
  payment_status: 'payment_status',
};

function mapMessage(r: Row): ChatMessageRecord {
  return {
    id: r.id as string,
    booking_id: r.booking_id as string,
    sender_id: r.sender_id as string,
    sender_name: r.sender_name as string,
    sender_role: r.sender_role as ChatMessageRecord['sender_role'],
    message: r.message as string,
    client_msg_id: opt(r.client_msg_id),
    created_at: iso(r.created_at)!,
  };
}

function mapNotification(r: Row): AppNotification {
  return {
    id: r.id as string,
    user_id: r.user_id as string,
    ride_id: opt(r.ride_id),
    booking_id: opt(r.booking_id),
    type: r.type as AppNotification['type'],
    title: r.title as string,
    message: r.message as string,
    sms_preview: opt(r.sms_preview),
    is_read: Boolean(r.is_read),
    created_at: iso(r.created_at)!,
  };
}

function mapComplaint(r: Row): ComplaintRecord {
  return {
    id: r.id as string,
    ticket_code: r.ticket_code as string,
    reporter_id: r.reporter_id as string,
    reporter_name: r.reporter_name as string,
    reporter_phone: r.reporter_phone as string,
    ride_id: opt(r.ride_id),
    driver_name: opt(r.driver_name),
    driver_plate: opt(r.driver_plate),
    route_summary: opt(r.route_summary),
    category: r.category as ComplaintRecord['category'],
    description: r.description as string,
    status: r.status as ComplaintStatus,
    created_at: iso(r.created_at)!,
  };
}

function mapSession(r: Row): SessionRecord {
  return {
    id: r.id as string,
    user_id: r.user_id as string,
    platform: r.platform as SessionRecord['platform'],
    mfa_verified: Boolean(r.mfa_verified),
    user_agent: opt(r.user_agent),
    ip: opt(r.ip),
    created_at: iso(r.created_at)!,
    last_seen_at: iso(r.last_seen_at)!,
    expires_at: iso(r.expires_at)!,
    revoked_at: iso(r.revoked_at),
    revoke_reason: opt(r.revoke_reason),
  };
}

function mapDocument(r: Row): DocumentRecord {
  return {
    id: r.id as string,
    owner_id: r.owner_id as string,
    doc_kind: r.doc_kind as DocumentRecord['doc_kind'],
    original_name: r.original_name as string,
    mime_type: r.mime_type as string,
    storage_key: r.storage_key as string,
    size_bytes: Number(r.size_bytes),
    sha256: r.sha256 as string,
    encryption_key_id: Number(r.encryption_key_id),
    created_at: iso(r.created_at)!,
  };
}

function mapSafetyAlert(r: Row): SafetyAlertRecord {
  return {
    id: r.id as string,
    booking_id: r.booking_id as string,
    ride_id: r.ride_id as string,
    triggered_by_user_id: r.triggered_by_user_id as string,
    triggered_by_name: r.triggered_by_name as string,
    route_summary: r.route_summary as string,
    lat: r.lat === null || r.lat === undefined ? undefined : Number(r.lat),
    lng: r.lng === null || r.lng === undefined ? undefined : Number(r.lng),
    note: opt(r.note),
    resolved_at: iso(r.resolved_at),
    created_at: iso(r.created_at)!,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

export class DuplicatePhoneError extends Error {
  constructor() {
    super('An account with this +92 number already exists.');
  }
}

export type RefreshRotation =
  | { status: 'ok'; session: SessionRecord }
  | { status: 'not_found' | 'expired' | 'revoked' }
  | { status: 'reused'; sessionId: string; usedAt: string };

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------
export class Repository {
  constructor(readonly db: Db) {}

  // ----- users ---------------------------------------------------------------
  async getUserById(userId: string): Promise<UserRecord | null> {
    const rows = await this.db.query('SELECT * FROM users WHERE id = $1', [userId]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async getUserByPhone(phoneE164: string): Promise<UserRecord | null> {
    const rows = await this.db.query('SELECT * FROM users WHERE phone_e164 = $1', [phoneE164]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listUsersByIds(ids: string[]): Promise<UserRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query('SELECT * FROM users WHERE id = ANY($1::text[])', [ids]);
    return rows.map(mapUser);
  }

  async countUsers(): Promise<number> {
    const rows = await this.db.query<{ n: string | number }>('SELECT COUNT(*) AS n FROM users');
    return Number(rows[0]?.n ?? 0);
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    const cols: string[] = ['id', 'created_at'];
    const vals: unknown[] = [user.id, user.created_at];
    for (const [field, col] of Object.entries(USER_COLUMNS)) {
      const v = (user as unknown as Record<string, unknown>)[field];
      if (v !== undefined) {
        cols.push(col);
        vals.push(v);
      }
    }
    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    try {
      const rows = await this.db.query(
        `INSERT INTO users (${cols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        vals
      );
      return mapUser(rows[0]);
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicatePhoneError();
      throw err;
    }
  }

  /** Pass null to clear a column; undefined fields are left untouched. */
  async updateUser(
    userId: string,
    patch: { [K in keyof UserRecord]?: UserRecord[K] | null },
    db: Db = this.db
  ): Promise<UserRecord | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [field, value] of Object.entries(patch)) {
      const col = USER_COLUMNS[field];
      if (!col || value === undefined) continue;
      vals.push(value);
      sets.push(`${col} = $${vals.length}`);
    }
    if (sets.length === 0) return this.getUserById(userId);
    vals.push(userId);
    const rows = await db.query(
      `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${vals.length} RETURNING *`,
      vals
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listDriverApplicants(): Promise<UserRecord[]> {
    const rows = await this.db.query(
      `SELECT * FROM users
        WHERE role <> 'admin' AND status = 'active'
          AND driver_verification_status IN ('pending', 'approved', 'rejected')
        ORDER BY (driver_verification_status = 'pending') DESC, updated_at DESC
        LIMIT 500`
    );
    return rows.map(mapUser);
  }

  async listAdmins(): Promise<UserRecord[]> {
    const rows = await this.db.query(`SELECT * FROM users WHERE role = 'admin' AND status = 'active'`);
    return rows.map(mapUser);
  }

  async listUsersPendingPurge(before: Date): Promise<UserRecord[]> {
    const rows = await this.db.query(
      `SELECT * FROM users WHERE status = 'deletion_pending' AND deletion_requested_at <= $1 LIMIT 200`,
      [before]
    );
    return rows.map(mapUser);
  }

  /** Rejected applicants whose decision is older than `before` and who still have documents. */
  async listRejectedApplicantsWithDocuments(before: Date): Promise<UserRecord[]> {
    const rows = await this.db.query(
      `SELECT u.* FROM users u
        WHERE u.driver_verification_status = 'rejected' AND u.driver_decided_at <= $1
          AND EXISTS (SELECT 1 FROM documents d WHERE d.owner_id = u.id)
        LIMIT 200`,
      [before]
    );
    return rows.map(mapUser);
  }

  /** Approved drivers inactive since `before` who still have documents. */
  async listInactiveDriversWithDocuments(before: Date): Promise<UserRecord[]> {
    const rows = await this.db.query(
      `SELECT u.* FROM users u
        WHERE u.driver_verification_status = 'approved'
          AND COALESCE(u.last_active_at, u.driver_decided_at, u.created_at) <= $1
          AND EXISTS (SELECT 1 FROM documents d WHERE d.owner_id = u.id)
        LIMIT 200`,
      [before]
    );
    return rows.map(mapUser);
  }

  /**
   * Removes personal data but keeps an anonymous row so other people's ride,
   * booking and rating history stays consistent.
   */
  async anonymiseUser(userId: string): Promise<void> {
    await this.db.tx(async (tx) => {
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM device_tokens WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM otp_challenges WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM booking_messages WHERE sender_id = $1', [userId]);
      await tx.query('DELETE FROM documents WHERE owner_id = $1', [userId]);
      await tx.query(
        `UPDATE complaints SET reporter_name = 'Deleted user', reporter_phone = 'deleted' WHERE reporter_id = $1`,
        [userId]
      );
      await tx.query(
        `UPDATE safety_alerts SET triggered_by_name = 'Deleted user' WHERE triggered_by_user_id = $1`,
        [userId]
      );
      await tx.query(
        `UPDATE users SET
           full_name = 'Deleted user', phone_e164 = NULL, phone_display = 'deleted', phone_verified = FALSE,
           password_hash = NULL, avatar_url = NULL, org_badge = NULL, car_model = NULL, car_color = NULL,
           plate_number = NULL, cnic_doc_id = NULL, license_doc_id = NULL, vehicle_card_doc_id = NULL,
           face_selfie_doc_id = NULL, cnic_file_name = NULL, license_file_name = NULL,
           vehicle_card_file_name = NULL, face_selfie_file_name = NULL, emergency_contact_name = NULL,
           emergency_contact_phone = NULL, mfa_enabled = FALSE, mfa_secret_enc = NULL,
           wallet_balance_pkr = 0, status = 'deleted', updated_at = NOW()
         WHERE id = $1`,
        [userId]
      );
    });
  }

  // ----- sessions ------------------------------------------------------------
  async createSession(
    session: Omit<SessionRecord, 'created_at' | 'last_seen_at' | 'revoked_at' | 'revoke_reason'>,
    refreshHash: string,
    refreshExpiresAt: Date
  ): Promise<void> {
    await this.db.tx(async (tx) => {
      await tx.query(
        `INSERT INTO sessions (id, user_id, platform, mfa_verified, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          session.id,
          session.user_id,
          session.platform,
          session.mfa_verified,
          session.user_agent ?? null,
          session.ip ?? null,
          session.expires_at,
        ]
      );
      await tx.query(
        'INSERT INTO refresh_tokens (token_hash, session_id, expires_at) VALUES ($1, $2, $3)',
        [refreshHash, session.id, refreshExpiresAt]
      );
    });
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    const rows = await this.db.query('SELECT * FROM sessions WHERE id = $1', [sessionId]);
    return rows[0] ? mapSession(rows[0]) : null;
  }

  async getSessionByRefreshHash(hash: string): Promise<SessionRecord | null> {
    const rows = await this.db.query(
      `SELECT s.* FROM refresh_tokens t JOIN sessions s ON s.id = t.session_id WHERE t.token_hash = $1`,
      [hash]
    );
    return rows[0] ? mapSession(rows[0]) : null;
  }

  async rotateRefreshToken(
    oldHash: string,
    newHash: string,
    expiresAt: Date,
    now: Date
  ): Promise<RefreshRotation> {
    return this.db.tx(async (tx) => {
      const rows = await tx.query(
        `SELECT t.used_at, t.expires_at AS token_expires_at, s.*
           FROM refresh_tokens t JOIN sessions s ON s.id = t.session_id
          WHERE t.token_hash = $1
          FOR UPDATE OF t`,
        [oldHash]
      );
      const row = rows[0];
      if (!row) return { status: 'not_found' } as const;
      const session = mapSession(row);
      if (session.revoked_at) return { status: 'revoked' } as const;
      if (row.used_at) {
        return { status: 'reused', sessionId: session.id, usedAt: iso(row.used_at)! } as const;
      }
      if (new Date(iso(row.token_expires_at)!) <= now || new Date(session.expires_at) <= now) {
        return { status: 'expired' } as const;
      }
      await tx.query('UPDATE refresh_tokens SET used_at = $1 WHERE token_hash = $2', [now, oldHash]);
      await tx.query(
        'INSERT INTO refresh_tokens (token_hash, session_id, expires_at) VALUES ($1, $2, $3)',
        [newHash, session.id, expiresAt]
      );
      const updated = await tx.query(
        'UPDATE sessions SET expires_at = $1, last_seen_at = $2 WHERE id = $3 RETURNING *',
        [expiresAt, now, session.id]
      );
      return { status: 'ok', session: mapSession(updated[0]) } as const;
    });
  }

  async revokeSession(sessionId: string, reason: string): Promise<void> {
    await this.db.query(
      `UPDATE sessions SET revoked_at = NOW(), revoke_reason = $2 WHERE id = $1 AND revoked_at IS NULL`,
      [sessionId, reason]
    );
  }

  async revokeUserSessions(userId: string, reason: string, exceptSessionId?: string): Promise<void> {
    await this.db.query(
      `UPDATE sessions SET revoked_at = NOW(), revoke_reason = $2
        WHERE user_id = $1 AND revoked_at IS NULL AND ($3::text IS NULL OR id <> $3)`,
      [userId, reason, exceptSessionId ?? null]
    );
  }

  async deleteStaleSessions(before: Date): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE expires_at < $1 OR revoked_at < $1', [before]);
  }

  // ----- OTP & rate limits ---------------------------------------------------
  async saveOtp(otp: OtpRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO otp_challenges (purpose, phone_e164, user_id, code_hash, attempts, expires_at)
       VALUES ($1, $2, $3, $4, 0, $5)
       ON CONFLICT (purpose, phone_e164) DO UPDATE
         SET user_id = EXCLUDED.user_id, code_hash = EXCLUDED.code_hash, attempts = 0,
             expires_at = EXCLUDED.expires_at, created_at = NOW()`,
      [otp.purpose, otp.phone_e164, otp.user_id, otp.code_hash, otp.expires_at]
    );
  }

  async getOtp(purpose: OtpPurpose, phoneE164: string): Promise<OtpRecord | null> {
    const rows = await this.db.query(
      'SELECT * FROM otp_challenges WHERE purpose = $1 AND phone_e164 = $2',
      [purpose, phoneE164]
    );
    const r = rows[0];
    return r
      ? {
          purpose: r.purpose as OtpPurpose,
          phone_e164: r.phone_e164 as string,
          user_id: r.user_id as string,
          code_hash: r.code_hash as string,
          attempts: Number(r.attempts),
          expires_at: iso(r.expires_at)!,
        }
      : null;
  }

  async incrementOtpAttempts(purpose: OtpPurpose, phoneE164: string): Promise<number> {
    const rows = await this.db.query<{ attempts: number }>(
      `UPDATE otp_challenges SET attempts = attempts + 1
        WHERE purpose = $1 AND phone_e164 = $2 RETURNING attempts`,
      [purpose, phoneE164]
    );
    return Number(rows[0]?.attempts ?? 99);
  }

  async deleteOtp(purpose: OtpPurpose, phoneE164: string): Promise<void> {
    await this.db.query('DELETE FROM otp_challenges WHERE purpose = $1 AND phone_e164 = $2', [purpose, phoneE164]);
  }

  async deleteExpiredOtps(now: Date): Promise<void> {
    await this.db.query('DELETE FROM otp_challenges WHERE expires_at < $1', [now]);
  }

  /** Fixed-window counter shared by every backend instance. */
  async hitRateLimit(key: string, windowMs: number, now: Date): Promise<{ hits: number; resetAt: Date }> {
    const resetAt = new Date(now.getTime() + windowMs);
    const rows = await this.db.query<{ hits: number; reset_at: unknown }>(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.reset_at <= $3 THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= $3 THEN $2 ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`,
      [key, resetAt, now]
    );
    return { hits: Number(rows[0].hits), resetAt: new Date(iso(rows[0].reset_at)!) };
  }

  async deleteExpiredRateLimits(now: Date): Promise<void> {
    await this.db.query('DELETE FROM rate_limits WHERE reset_at < $1', [now]);
  }

  // ----- documents -----------------------------------------------------------
  async createDocument(doc: DocumentRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO documents (id, owner_id, doc_kind, original_name, mime_type, storage_key, size_bytes, sha256, encryption_key_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        doc.id,
        doc.owner_id,
        doc.doc_kind,
        doc.original_name,
        doc.mime_type,
        doc.storage_key,
        doc.size_bytes,
        doc.sha256,
        doc.encryption_key_id,
        doc.created_at,
      ]
    );
  }

  async getDocument(docId: string): Promise<DocumentRecord | null> {
    const rows = await this.db.query('SELECT * FROM documents WHERE id = $1', [docId]);
    return rows[0] ? mapDocument(rows[0]) : null;
  }

  async listDocumentsByOwner(ownerId: string): Promise<DocumentRecord[]> {
    const rows = await this.db.query('SELECT * FROM documents WHERE owner_id = $1', [ownerId]);
    return rows.map(mapDocument);
  }

  async deleteDocument(docId: string): Promise<void> {
    await this.db.query('DELETE FROM documents WHERE id = $1', [docId]);
  }

  // ----- rides ---------------------------------------------------------------
  async getRide(rideId: string, db: Db = this.db): Promise<RideRecord | null> {
    const rows = await db.query(`SELECT ${RIDE_SELECT} FROM rides WHERE id = $1`, [rideId]);
    return rows[0] ? mapRide(rows[0]) : null;
  }

  /**
   * Bookable rides (active/full, not older than yesterday) plus, when a user is
   * given, every ride that user drives or holds a booking on.
   */
  async listRides(participantId?: string): Promise<RideRecord[]> {
    const rows = await this.db.query(
      `SELECT ${RIDE_SELECT} FROM rides r
        WHERE (r.status IN ('active', 'full') AND (r.ride_date >= CURRENT_DATE - 1 OR r.is_recurring))
           OR ($1::text IS NOT NULL AND (
                r.driver_id = $1
                OR EXISTS (SELECT 1 FROM bookings b WHERE b.ride_id = r.id AND b.passenger_id = $1)))
        ORDER BY r.ride_date DESC, r.created_at DESC
        LIMIT 500`,
      [participantId ?? null]
    );
    return rows.map(mapRide);
  }

  async listRidesByDriver(driverId: string): Promise<RideRecord[]> {
    const rows = await this.db.query(
      `SELECT ${RIDE_SELECT} FROM rides WHERE driver_id = $1 ORDER BY ride_date DESC LIMIT 500`,
      [driverId]
    );
    return rows.map(mapRide);
  }

  async createRide(ride: RideRecord): Promise<RideRecord> {
    const rows = await this.db.query(
      `INSERT INTO rides (id, driver_id, ride_type, start_location, destination, start_coords, dest_coords,
          waypoints, ride_date, departure_time, is_recurring, total_seats, available_seats, fare_per_seat,
          status, trip_stage, stage_updated_at, live_driver_location, notes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::date, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, $19)
       RETURNING ${RIDE_SELECT}`,
      [
        ride.id,
        ride.driver_id,
        ride.ride_type,
        ride.start_location,
        ride.destination,
        ride.start_coords ? JSON.stringify(ride.start_coords) : null,
        ride.dest_coords ? JSON.stringify(ride.dest_coords) : null,
        JSON.stringify(ride.waypoints ?? []),
        ride.ride_date,
        ride.departure_time,
        ride.is_recurring,
        ride.total_seats,
        ride.available_seats,
        ride.fare_per_seat,
        ride.status,
        ride.trip_stage ?? 'scheduled',
        ride.stage_updated_at ?? null,
        ride.live_driver_location ? JSON.stringify(ride.live_driver_location) : null,
        ride.notes ?? null,
      ]
    );
    return mapRide(rows[0]);
  }

  async updateRide(
    rideId: string,
    patch: { [K in keyof RideRecord]?: RideRecord[K] | null },
    db: Db = this.db
  ): Promise<RideRecord | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [field, value] of Object.entries(patch)) {
      const spec = RIDE_COLUMNS[field];
      if (!spec || value === undefined) continue;
      vals.push(spec.json && value !== null ? JSON.stringify(value) : value);
      sets.push(`${spec.col} = $${vals.length}${spec.json ? '::jsonb' : ''}`);
    }
    if (sets.length === 0) return this.getRide(rideId, db);
    vals.push(rideId);
    const rows = await db.query(
      `UPDATE rides SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING ${RIDE_SELECT}`,
      vals
    );
    return rows[0] ? mapRide(rows[0]) : null;
  }

  async rideHasConfirmedBookings(rideId: string): Promise<boolean> {
    const rows = await this.db.query(
      `SELECT 1 FROM bookings WHERE ride_id = $1 AND status = 'confirmed' LIMIT 1`,
      [rideId]
    );
    return rows.length > 0;
  }

  /** Completed/cancelled rides older than `before` that still hold a live location and had no SOS. */
  async listRidesWithStaleLocation(before: Date): Promise<string[]> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT r.id FROM rides r
        WHERE r.live_driver_location IS NOT NULL
          AND r.status IN ('completed', 'cancelled')
          AND COALESCE(r.completed_at, r.stage_updated_at, r.created_at) <= $1
          AND NOT EXISTS (SELECT 1 FROM safety_alerts a WHERE a.ride_id = r.id)
        LIMIT 500`,
      [before]
    );
    return rows.map((r) => r.id);
  }

  /** Driver cancels a whole ride: every confirmed booking is cancelled and wallet payments refunded. */
  async cancelRide(
    rideId: string,
    driverId: string
  ): Promise<{ ok: true; ride: RideRecord; cancelled: BookingRecord[] } | { ok: false; code: 'RIDE_NOT_FOUND' | 'RIDE_CLOSED' }> {
    return this.db.tx(async (tx) => {
      const rideRows = await tx.query(`SELECT ${RIDE_SELECT} FROM rides WHERE id = $1 FOR UPDATE`, [rideId]);
      if (!rideRows[0]) return { ok: false, code: 'RIDE_NOT_FOUND' } as const;
      const ride = mapRide(rideRows[0]);
      if (ride.driver_id !== driverId) return { ok: false, code: 'RIDE_NOT_FOUND' } as const;
      if (ride.status === 'completed' || ride.status === 'cancelled' || ride.trip_stage === 'in_progress') {
        return { ok: false, code: 'RIDE_CLOSED' } as const;
      }
      const bookingRows = await tx.query(
        `SELECT * FROM bookings WHERE ride_id = $1 AND status = 'confirmed' FOR UPDATE`,
        [rideId]
      );
      const cancelled: BookingRecord[] = [];
      for (const row of bookingRows) {
        const booking = mapBooking(row);
        const refund = booking.payment_method === 'wallet' && booking.payment_status === 'paid';
        if (refund) await this.refundWallet(tx, booking, ride.driver_id);
        const updated = await tx.query(
          `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = 'driver',
             payment_status = CASE WHEN $2 THEN 'refunded' ELSE payment_status END
           WHERE id = $1 RETURNING *`,
          [booking.id, refund]
        );
        cancelled.push(mapBooking(updated[0]));
      }
      const updatedRide = await this.updateRide(
        rideId,
        { status: 'cancelled', available_seats: ride.total_seats, completed_at: new Date().toISOString() },
        tx
      );
      return { ok: true, ride: updatedRide!, cancelled } as const;
    });
  }

  // ----- bookings --------------------------------------------------------------
  async getBooking(bookingId: string): Promise<BookingRecord | null> {
    const rows = await this.db.query('SELECT * FROM bookings WHERE id = $1', [bookingId]);
    return rows[0] ? mapBooking(rows[0]) : null;
  }

  async getBookingByShareToken(token: string): Promise<BookingRecord | null> {
    const rows = await this.db.query('SELECT * FROM bookings WHERE live_share_token = $1', [token]);
    return rows[0] ? mapBooking(rows[0]) : null;
  }

  async listBookingsByPassenger(passengerId: string): Promise<BookingRecord[]> {
    const rows = await this.db.query(
      'SELECT * FROM bookings WHERE passenger_id = $1 ORDER BY created_at DESC LIMIT 500',
      [passengerId]
    );
    return rows.map(mapBooking);
  }

  async listBookingsForRides(rideIds: string[]): Promise<BookingRecord[]> {
    if (rideIds.length === 0) return [];
    const rows = await this.db.query(
      'SELECT * FROM bookings WHERE ride_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 2000',
      [rideIds]
    );
    return rows.map(mapBooking);
  }

  async listConfirmedBookingsForRide(rideId: string): Promise<BookingRecord[]> {
    const rows = await this.db.query(
      `SELECT * FROM bookings WHERE ride_id = $1 AND status = 'confirmed'`,
      [rideId]
    );
    return rows.map(mapBooking);
  }

  async listActiveBookingsForPassenger(passengerId: string): Promise<BookingRecord[]> {
    const rows = await this.db.query(
      `SELECT b.* FROM bookings b JOIN rides r ON r.id = b.ride_id
        WHERE b.passenger_id = $1 AND b.status = 'confirmed' AND r.status IN ('active', 'full')`,
      [passengerId]
    );
    return rows.map(mapBooking);
  }

  async hasConfirmedBooking(rideId: string, passengerId: string): Promise<boolean> {
    const rows = await this.db.query(
      `SELECT 1 FROM bookings WHERE ride_id = $1 AND passenger_id = $2 AND status = 'confirmed' LIMIT 1`,
      [rideId, passengerId]
    );
    return rows.length > 0;
  }

  async updateBooking(
    bookingId: string,
    patch: { [K in keyof BookingRecord]?: BookingRecord[K] | null }
  ): Promise<BookingRecord | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [field, value] of Object.entries(patch)) {
      const col = BOOKING_COLUMNS[field];
      if (!col || value === undefined) continue;
      vals.push(value);
      sets.push(`${col} = $${vals.length}`);
    }
    if (sets.length === 0) return this.getBooking(bookingId);
    vals.push(bookingId);
    const rows = await this.db.query(
      `UPDATE bookings SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`,
      vals
    );
    return rows[0] ? mapBooking(rows[0]) : null;
  }

  /** Atomic seat reservation: the ride row is locked so two passengers can never take the same seat. */
  async bookSeat(input: BookSeatInput): Promise<BookSeatResult> {
    return this.db.tx(async (tx) => {
      const rideRows = await tx.query(`SELECT ${RIDE_SELECT} FROM rides WHERE id = $1 FOR UPDATE`, [input.rideId]);
      if (!rideRows[0]) return { ok: false, code: 'RIDE_NOT_FOUND' } as const;
      const ride = mapRide(rideRows[0]);
      if (ride.status === 'completed' || ride.status === 'cancelled') {
        return { ok: false, code: 'RIDE_CLOSED' } as const;
      }
      if (ride.driver_id === input.passengerId) return { ok: false, code: 'OWN_RIDE' } as const;
      if (ride.status !== 'active' || ride.available_seats < input.seats) {
        return { ok: false, code: 'CAR_FULL', available: ride.available_seats } as const;
      }
      const dup = await tx.query(
        `SELECT 1 FROM bookings WHERE ride_id = $1 AND passenger_id = $2 AND status = 'confirmed'`,
        [ride.id, input.passengerId]
      );
      if (dup.length > 0) return { ok: false, code: 'DUPLICATE_BOOKING' } as const;

      const total = ride.fare_per_seat * input.seats;
      let paymentStatus: 'pending' | 'paid' = 'pending';
      if (input.method === 'wallet') {
        const debited = await tx.query<{ wallet_balance_pkr: number }>(
          `UPDATE users SET wallet_balance_pkr = wallet_balance_pkr - $1, updated_at = NOW()
            WHERE id = $2 AND wallet_balance_pkr >= $1 RETURNING wallet_balance_pkr`,
          [total, input.passengerId]
        );
        if (debited.length === 0) {
          const bal = await tx.query<{ wallet_balance_pkr: number }>(
            'SELECT wallet_balance_pkr FROM users WHERE id = $1',
            [input.passengerId]
          );
          return {
            ok: false,
            code: 'INSUFFICIENT_FUNDS',
            balance: Number(bal[0]?.wallet_balance_pkr ?? 0),
            required: total,
          } as const;
        }
        await tx.query(
          `UPDATE users SET wallet_balance_pkr = wallet_balance_pkr + $1, updated_at = NOW() WHERE id = $2`,
          [total, ride.driver_id]
        );
        paymentStatus = 'paid';
      }

      const bookingRows = await tx.query(
        `INSERT INTO bookings (id, ride_id, passenger_id, pickup_stop, pickup_coords, seats_booked,
            fare_at_booking, total_fare_pkr, payment_method, payment_channel, payment_reference,
            payment_status, status, ride_pin, live_share_token)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, 'confirmed', $13, $14)
         RETURNING *`,
        [
          input.bookingId,
          ride.id,
          input.passengerId,
          input.pickupStop,
          input.pickupCoords ? JSON.stringify(input.pickupCoords) : null,
          input.seats,
          ride.fare_per_seat,
          total,
          input.method,
          input.channel ?? null,
          input.reference ?? null,
          paymentStatus,
          input.ridePin,
          input.shareToken,
        ]
      );
      if (input.method === 'wallet') {
        await tx.query(
          `INSERT INTO wallet_transactions (id, user_id, booking_id, amount_pkr, tx_type) VALUES
             ($1, $2, $3, $4, 'booking_debit'), ($5, $6, $3, $7, 'ride_credit')`,
          [id('wtx'), input.passengerId, input.bookingId, -total, id('wtx'), ride.driver_id, total]
        );
      }
      const remaining = ride.available_seats - input.seats;
      const updatedRide = await this.updateRide(
        ride.id,
        { available_seats: remaining, status: remaining === 0 ? 'full' : ride.status },
        tx
      );
      const bal = await tx.query<{ wallet_balance_pkr: number }>(
        'SELECT wallet_balance_pkr FROM users WHERE id = $1',
        [input.passengerId]
      );
      return {
        ok: true,
        booking: mapBooking(bookingRows[0]),
        ride: updatedRide!,
        passengerBalance: Number(bal[0]?.wallet_balance_pkr ?? 0),
      } as const;
    });
  }

  private async refundWallet(tx: Db, booking: BookingRecord, driverId: string) {
    await tx.query(
      `UPDATE users SET wallet_balance_pkr = wallet_balance_pkr + $1, updated_at = NOW() WHERE id = $2`,
      [booking.total_fare_pkr, booking.passenger_id]
    );
    await tx.query(
      `UPDATE users SET wallet_balance_pkr = GREATEST(0, wallet_balance_pkr - $1), updated_at = NOW() WHERE id = $2`,
      [booking.total_fare_pkr, driverId]
    );
    await tx.query(
      `INSERT INTO wallet_transactions (id, user_id, booking_id, amount_pkr, tx_type) VALUES
         ($1, $2, $3, $4, 'refund'), ($5, $6, $3, $7, 'refund_debit')`,
      [id('wtx'), booking.passenger_id, booking.id, booking.total_fare_pkr, id('wtx'), driverId, -booking.total_fare_pkr]
    );
  }

  /** Passenger cancels their own seat (or the system cancels it, e.g. on account deletion). */
  async cancelBooking(bookingId: string, passengerId: string, cancelledBy: string): Promise<CancelBookingResult> {
    return this.db.tx(async (tx) => {
      const rows = await tx.query(
        `SELECT * FROM bookings WHERE id = $1 AND passenger_id = $2 FOR UPDATE`,
        [bookingId, passengerId]
      );
      if (!rows[0]) return { ok: false, code: 'BOOKING_NOT_FOUND' } as const;
      const booking = mapBooking(rows[0]);
      if (booking.status !== 'confirmed') return { ok: false, code: 'BOOKING_NOT_FOUND' } as const;

      const rideRows = await tx.query(`SELECT ${RIDE_SELECT} FROM rides WHERE id = $1 FOR UPDATE`, [booking.ride_id]);
      const ride = rideRows[0] ? mapRide(rideRows[0]) : null;
      if (ride && (ride.status === 'completed' || ride.trip_stage === 'completed')) {
        return { ok: false, code: 'RIDE_COMPLETED' } as const;
      }

      const refund = Boolean(ride) && booking.payment_method === 'wallet' && booking.payment_status === 'paid';
      if (refund && ride) await this.refundWallet(tx, booking, ride.driver_id);

      const updated = await tx.query(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = $2,
           payment_status = CASE WHEN $3 THEN 'refunded' ELSE payment_status END
         WHERE id = $1 RETURNING *`,
        [bookingId, cancelledBy, refund]
      );

      let updatedRide: RideRecord | null = ride;
      if (ride && ride.status !== 'cancelled') {
        const restored = Math.min(ride.total_seats, ride.available_seats + booking.seats_booked);
        updatedRide = await this.updateRide(
          ride.id,
          { available_seats: restored, status: ride.status === 'full' && restored > 0 ? 'active' : ride.status },
          tx
        );
      }
      const bal = await tx.query<{ wallet_balance_pkr: number }>(
        'SELECT wallet_balance_pkr FROM users WHERE id = $1',
        [passengerId]
      );
      return {
        ok: true,
        booking: mapBooking(updated[0]),
        ride: updatedRide,
        passengerBalance: Number(bal[0]?.wallet_balance_pkr ?? 0),
        refunded: refund,
      } as const;
    });
  }

  async submitRating(
    bookingId: string,
    passengerId: string,
    stars: number,
    comment: string | undefined
  ): Promise<
    | { ok: true; booking: BookingRecord; driver: UserRecord | null }
    | { ok: false; code: 'BOOKING_NOT_FOUND' | 'NOT_CONFIRMED' | 'RIDE_NOT_COMPLETED' | 'ALREADY_RATED' }
  > {
    return this.db.tx(async (tx) => {
      const rows = await tx.query(
        'SELECT * FROM bookings WHERE id = $1 AND passenger_id = $2 FOR UPDATE',
        [bookingId, passengerId]
      );
      if (!rows[0]) return { ok: false, code: 'BOOKING_NOT_FOUND' } as const;
      const booking = mapBooking(rows[0]);
      if (booking.status !== 'confirmed') return { ok: false, code: 'NOT_CONFIRMED' } as const;
      const ride = await this.getRide(booking.ride_id, tx);
      if (!ride || ride.status !== 'completed') return { ok: false, code: 'RIDE_NOT_COMPLETED' } as const;
      if (booking.rating_submitted !== undefined) return { ok: false, code: 'ALREADY_RATED' } as const;

      const updated = await tx.query(
        'UPDATE bookings SET rating_submitted = $2, rating_comment = $3 WHERE id = $1 RETURNING *',
        [bookingId, stars, comment ?? null]
      );
      const driverRows = await tx.query(
        `UPDATE users SET
           rating = GREATEST(1, LEAST(5, ROUND(((rating * total_ratings) + $2)::numeric / (total_ratings + 1), 2))),
           total_ratings = total_ratings + 1, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [ride.driver_id, stars]
      );
      return {
        ok: true,
        booking: mapBooking(updated[0]),
        driver: driverRows[0] ? mapUser(driverRows[0]) : null,
      } as const;
    });
  }

  // ----- chat ------------------------------------------------------------------
  async listMessages(bookingId: string, limit = 300): Promise<ChatMessageRecord[]> {
    const rows = await this.db.query(
      `SELECT * FROM (
         SELECT * FROM booking_messages WHERE booking_id = $1 ORDER BY created_at DESC LIMIT $2
       ) m ORDER BY created_at ASC`,
      [bookingId, limit]
    );
    return rows.map(mapMessage);
  }

  /** Idempotent on (booking, sender, client_msg_id): a retried send returns the original message. */
  async addMessage(msg: ChatMessageRecord): Promise<{ message: ChatMessageRecord; duplicate: boolean }> {
    const rows = await this.db.query(
      `INSERT INTO booking_messages (id, booking_id, sender_id, sender_name, sender_role, message, client_msg_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (booking_id, sender_id, client_msg_id) WHERE client_msg_id IS NOT NULL DO NOTHING
       RETURNING *`,
      [
        msg.id,
        msg.booking_id,
        msg.sender_id,
        msg.sender_name,
        msg.sender_role,
        msg.message,
        msg.client_msg_id ?? null,
        msg.created_at,
      ]
    );
    if (rows[0]) return { message: mapMessage(rows[0]), duplicate: false };
    const existing = await this.db.query(
      'SELECT * FROM booking_messages WHERE booking_id = $1 AND sender_id = $2 AND client_msg_id = $3',
      [msg.booking_id, msg.sender_id, msg.client_msg_id]
    );
    return { message: mapMessage(existing[0]), duplicate: true };
  }

  // ----- notifications -----------------------------------------------------------
  async addNotifications(list: AppNotification[]): Promise<void> {
    for (const n of list) {
      await this.db.query(
        `INSERT INTO notifications (id, user_id, ride_id, booking_id, type, title, message, sms_preview, is_read, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          n.id,
          n.user_id,
          n.ride_id ?? null,
          n.booking_id ?? null,
          n.type,
          n.title,
          n.message,
          n.sms_preview ?? null,
          n.is_read,
          n.created_at,
        ]
      );
    }
  }

  async listNotifications(userId: string, limit = 100): Promise<AppNotification[]> {
    const rows = await this.db.query(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [userId, limit]
    );
    return rows.map(mapNotification);
  }

  async markNotificationsRead(userId: string, notificationId?: string): Promise<void> {
    await this.db.query(
      `UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND ($2::text IS NULL OR id = $2)`,
      [userId, notificationId ?? null]
    );
  }

  // ----- push devices --------------------------------------------------------------
  async upsertDeviceToken(device: DeviceTokenRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO device_tokens (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_seen_at = NOW()`,
      [device.token, device.user_id, device.platform]
    );
  }

  async listDeviceTokens(userId: string): Promise<DeviceTokenRecord[]> {
    const rows = await this.db.query<DeviceTokenRecord>(
      'SELECT token, user_id, platform FROM device_tokens WHERE user_id = $1',
      [userId]
    );
    return rows;
  }

  async deleteDeviceToken(token: string, userId?: string): Promise<void> {
    await this.db.query(
      'DELETE FROM device_tokens WHERE token = $1 AND ($2::text IS NULL OR user_id = $2)',
      [token, userId ?? null]
    );
  }

  async deleteDeviceTokensForUser(userId: string): Promise<void> {
    await this.db.query('DELETE FROM device_tokens WHERE user_id = $1', [userId]);
  }

  // ----- complaints ----------------------------------------------------------------
  async createComplaint(c: ComplaintRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO complaints (id, ticket_code, reporter_id, reporter_name, reporter_phone, ride_id, driver_name,
          driver_plate, route_summary, category, description, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        c.id,
        c.ticket_code,
        c.reporter_id,
        c.reporter_name,
        c.reporter_phone,
        c.ride_id ?? null,
        c.driver_name ?? null,
        c.driver_plate ?? null,
        c.route_summary ?? null,
        c.category,
        c.description,
        c.status,
        c.created_at,
      ]
    );
  }

  async listComplaintsByReporter(reporterId: string): Promise<ComplaintRecord[]> {
    const rows = await this.db.query(
      'SELECT * FROM complaints WHERE reporter_id = $1 ORDER BY created_at DESC LIMIT 200',
      [reporterId]
    );
    return rows.map(mapComplaint);
  }

  async listComplaints(): Promise<ComplaintRecord[]> {
    const rows = await this.db.query('SELECT * FROM complaints ORDER BY created_at DESC LIMIT 500');
    return rows.map(mapComplaint);
  }

  async updateComplaintStatus(complaintId: string, status: ComplaintStatus): Promise<ComplaintRecord | null> {
    const rows = await this.db.query('UPDATE complaints SET status = $2 WHERE id = $1 RETURNING *', [
      complaintId,
      status,
    ]);
    return rows[0] ? mapComplaint(rows[0]) : null;
  }

  // ----- safety --------------------------------------------------------------------
  async createSafetyAlert(alert: SafetyAlertRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO safety_alerts (id, booking_id, ride_id, triggered_by_user_id, triggered_by_name, route_summary, lat, lng, note, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        alert.id,
        alert.booking_id,
        alert.ride_id,
        alert.triggered_by_user_id,
        alert.triggered_by_name,
        alert.route_summary,
        alert.lat ?? null,
        alert.lng ?? null,
        alert.note ?? null,
        alert.created_at,
      ]
    );
  }

  async listSafetyAlerts(limit = 200): Promise<SafetyAlertRecord[]> {
    const rows = await this.db.query('SELECT * FROM safety_alerts ORDER BY created_at DESC LIMIT $1', [limit]);
    return rows.map(mapSafetyAlert);
  }

  async resolveSafetyAlert(alertId: string): Promise<SafetyAlertRecord | null> {
    const rows = await this.db.query(
      'UPDATE safety_alerts SET resolved_at = COALESCE(resolved_at, NOW()) WHERE id = $1 RETURNING *',
      [alertId]
    );
    return rows[0] ? mapSafetyAlert(rows[0]) : null;
  }

  // ----- logs ------------------------------------------------------------------------
  async logSms(entry: {
    recipientUserId?: string;
    purpose: string;
    channel: string;
    delivered: boolean;
    bookingId?: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO sms_outbox (id, recipient_user_id, purpose, channel, delivered, booking_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id('sms'), entry.recipientUserId ?? null, entry.purpose, entry.channel, entry.delivered, entry.bookingId ?? null]
    );
  }

  async addAudit(entry: AuditEntry): Promise<void> {
    await this.db.query(
      `INSERT INTO audit_log (id, actor_id, action, target_type, target_id, metadata, ip) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        id('audit'),
        entry.actor_id ?? null,
        entry.action,
        entry.target_type ?? null,
        entry.target_id ?? null,
        JSON.stringify(entry.metadata ?? {}),
        entry.ip ?? null,
      ]
    );
  }

  async listAudit(limit = 200): Promise<Array<AuditEntry & { id: string; created_at: string }>> {
    const rows = await this.db.query('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT $1', [limit]);
    return rows.map((r) => ({
      id: r.id as string,
      actor_id: opt(r.actor_id),
      action: r.action as string,
      target_type: opt(r.target_type),
      target_id: opt(r.target_id),
      metadata: json<Record<string, unknown>>(r.metadata) ?? {},
      ip: opt(r.ip),
      created_at: iso(r.created_at)!,
    }));
  }

  async ping(): Promise<void> {
    await this.db.query('SELECT 1');
  }
}
