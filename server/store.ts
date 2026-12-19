import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { resolveLocationCoords } from '../src/data/mockData';
import type {
  AppNotification,
  Booking,
  BookingChatMessage,
  DemoAccountPreview,
  DriverDocKind,
  PublicDriverProfile,
  Ride,
  UserProfile,
} from '../src/types/routemate';

const TODAY_ISO = new Date().toISOString().split('T')[0];
export const TERMS_VERSION = '2026.1';

export const PRIVATE_DOCS_DIR = path.resolve(process.cwd(), 'private_uploads', 'docs');
try {
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
} catch {
  // Handled when saving files
}

export interface ServerUserRecord extends UserProfile {
  password_hash?: string;
}

export interface PrivateDocumentRecord {
  id: string;
  owner_id: string;
  doc_kind: DriverDocKind;
  original_name: string;
  mime_type: string;
  storage_filename: string;
  size_bytes: number;
  created_at: string;
}

export interface OtpChallengeRecord {
  phone_normalized: string;
  user_id: string;
  code_hash: string;
  expires_at: number;
  attempts: number;
  locked: boolean;
}

export interface SmsDispatchRecord {
  id: string;
  booking_id: string;
  recipient_user_id: string;
  recipient_phone: string;
  message: string;
  channel: 'twilio' | 'custom_gateway' | 'in_app_sms_queue';
  created_at: string;
}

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
  created_at: string;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const OTP_HMAC_SECRET =
  process.env.OTP_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

export function validateStrongPassword(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must include at least one uppercase letter (A-Z).');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must include at least one lowercase letter (a-z).');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('Password must include at least one number (0-9).');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push('Password must include at least one special symbol (e.g. !@#$%&*).');
  }
  return { valid: errors.length === 0, errors };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashOtpCode(phoneNormalized: string, code: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`${phoneNormalized}:${code}`)
    .digest('hex');
}

export function verifyOtpHash(
  phoneNormalized: string,
  code: string,
  expectedHex: string
): boolean {
  const actualHex = hashOtpCode(phoneNormalized, code);
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function toClientUserProfile(record: ServerUserRecord): UserProfile {
  const { password_hash: _omit, ...safe } = record;
  return safe;
}

export function toPublicDriverProfile(record: ServerUserRecord): PublicDriverProfile {
  return {
    id: record.id,
    full_name: record.full_name,
    avatar_url: record.avatar_url,
    is_verified: record.is_verified,
    org_badge: record.org_badge,
    role: record.role,
    driver_verification_status: record.driver_verification_status,
    car_model: record.car_model,
    car_color: record.car_color,
    plate_number: record.plate_number,
    cnic_verified: record.cnic_verified,
    license_verified: record.license_verified,
    vehicle_card_verified: record.vehicle_card_verified,
    face_verified: record.face_verified,
    rating: record.rating,
    total_ratings: record.total_ratings,
  };
}

export function toDemoAccountPreview(record: ServerUserRecord): DemoAccountPreview {
  return {
    id: record.id,
    full_name: record.full_name,
    avatar_url: record.avatar_url,
    is_verified: record.is_verified,
    org_badge: record.org_badge,
    role: record.role,
  };
}

// Seeded users (passwords hashed with scrypt; admin uses ADMIN_PASSWORD env var if configured)
const DEMO_SEED_PASSWORD_HASH = hashPassword(
  process.env.DEMO_USER_PASSWORD || crypto.randomBytes(16).toString('hex')
);

export const usersStore: ServerUserRecord[] = [
  {
    id: 'user-passenger-1',
    full_name: 'Zainab Tariq',
    phone_whatsapp: '+92 312 5489210',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_zainab_1795817900440.jpg',
    is_verified: true,
    org_badge: 'NUTECH CS',
    role: 'passenger',
    driver_verification_status: 'none',
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    emergency_contact_name: 'Tariq Mehmood (Father)',
    emergency_contact_phone: '+92 312 0009911',
    wallet_balance_pkr: 2500,
    rating: 4.9,
    total_ratings: 14,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'driver-1',
    full_name: 'Hamza Abbasi',
    phone_whatsapp: '+92 300 9514208',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_hamza_1795817900895.jpg',
    is_verified: true,
    org_badge: 'NUTECH Faculty',
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    car_model: 'Honda City 1.5 Aspire',
    car_color: 'Lunar Silver',
    plate_number: 'ICT-4821',
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 4200,
    rating: 4.9,
    total_ratings: 42,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'driver-2',
    full_name: 'Usman Jadoon',
    phone_whatsapp: '+92 333 5028491',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_usman_1795817901660.jpg',
    is_verified: true,
    org_badge: 'Hazara Verified',
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    car_model: 'Toyota Corolla GLi',
    car_color: 'Attitude Black',
    plate_number: 'ABT-719',
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 3100,
    rating: 4.8,
    total_ratings: 67,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'driver-3',
    full_name: 'Bilal Qureshi',
    phone_whatsapp: '+92 321 8841203',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_bilal_1795817900895.jpg',
    is_verified: true,
    org_badge: 'NUST Alumni',
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    car_model: 'Suzuki Alto VXL AGS',
    car_color: 'Pearl White',
    plate_number: 'ISB-9024',
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 1850,
    rating: 4.7,
    total_ratings: 29,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'driver-4',
    full_name: 'Ayesha Malik',
    phone_whatsapp: '+92 345 5192044',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_ayesha_1795817901627.jpg',
    is_verified: true,
    org_badge: 'PTCL HQ',
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    car_model: 'Kia Picanto AT',
    car_color: 'Sparkling Silver',
    plate_number: 'ICT-3310',
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 3900,
    rating: 5.0,
    total_ratings: 31,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'driver-5',
    full_name: 'Saad Gondal',
    phone_whatsapp: '+92 301 7763419',
    phone_verified: true,
    avatar_url: '/src/assets/images/avatar_saad_1795817901658.jpg',
    is_verified: true,
    org_badge: 'FAST-NUCES',
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    car_model: 'Toyota Yaris 1.3',
    car_color: 'Super White',
    plate_number: 'LHR-6412',
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 5400,
    rating: 4.8,
    total_ratings: 53,
    password_hash: DEMO_SEED_PASSWORD_HASH,
  },
  {
    id: 'admin-1',
    full_name: 'RouteMate Trust & Safety Admin',
    phone_whatsapp: '+92 300 0000001',
    phone_verified: true,
    is_verified: true,
    org_badge: 'RouteMate HQ',
    role: 'admin',
    driver_verification_status: 'none',
    terms_accepted_at: '2026-11-01T08:00:00Z',
    terms_version: TERMS_VERSION,
    wallet_balance_pkr: 0,
    rating: 5.0,
    total_ratings: 1,
    password_hash: process.env.ADMIN_PASSWORD
      ? hashPassword(process.env.ADMIN_PASSWORD)
      : undefined,
  },
];

export const ridesStore: Ride[] = [
  {
    id: 'ride-1',
    driver_id: 'driver-1',
    ride_type: 'intra_city',
    start_location: 'Alipur Farash',
    destination: 'NUTECH University (I-12)',
    start_coords: resolveLocationCoords('Alipur Farash'),
    dest_coords: resolveLocationCoords('NUTECH University (I-12)'),
    waypoints: [
      { name: 'Khanna Pul', eta: '07:45 AM', coords: resolveLocationCoords('Khanna Pul') },
      { name: 'Faizabad Interchange', eta: '08:00 AM', coords: resolveLocationCoords('Faizabad Interchange') },
      { name: 'G-11 Markaz', eta: '08:15 AM', coords: resolveLocationCoords('G-11 Markaz') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '07:30 AM',
    is_recurring: true,
    total_seats: 4,
    available_seats: 2,
    fare_per_seat: 250,
    status: 'active',
    trip_stage: 'scheduled',
    notes: 'AC on, punctual departure from Alipur main stop. Students preferred.',
  },
  {
    id: 'ride-2',
    driver_id: 'driver-2',
    ride_type: 'inter_city',
    start_location: 'Abbottabad (Mandian)',
    destination: 'Islamabad (Zero Point)',
    start_coords: resolveLocationCoords('Abbottabad (Mandian)'),
    dest_coords: resolveLocationCoords('Islamabad (Zero Point)'),
    waypoints: [
      { name: 'Abbottabad (Fawara Chowk)', eta: '06:45 AM', coords: resolveLocationCoords('Abbottabad (Fawara Chowk)') },
      { name: 'Havelian Interchange', eta: '07:10 AM', coords: resolveLocationCoords('Havelian Interchange') },
      { name: 'Taxila / Brahma Bahtar', eta: '08:05 AM', coords: resolveLocationCoords('Taxila / Brahma Bahtar') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '06:30 AM',
    is_recurring: false,
    total_seats: 3,
    available_seats: 1,
    fare_per_seat: 850,
    status: 'active',
    trip_stage: 'scheduled',
    notes: 'Via Hazara Motorway (M-15). Smooth 1h 50m drive, one small bag per person.',
  },
  {
    id: 'ride-3',
    driver_id: 'driver-4',
    ride_type: 'intra_city',
    start_location: 'Bahria Town Phase 7',
    destination: 'Blue Area (Jinnah Ave)',
    start_coords: resolveLocationCoords('Bahria Town Phase 7'),
    dest_coords: resolveLocationCoords('Blue Area (Jinnah Ave)'),
    waypoints: [
      { name: 'PWD / Korang Road', eta: '08:20 AM', coords: resolveLocationCoords('PWD / Korang Road') },
      { name: 'Khanna Pul', eta: '08:35 AM', coords: resolveLocationCoords('Khanna Pul') },
      { name: 'Zero Point', eta: '08:50 AM', coords: resolveLocationCoords('Zero Point') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '08:05 AM',
    is_recurring: true,
    total_seats: 3,
    available_seats: 3,
    fare_per_seat: 300,
    status: 'active',
    trip_stage: 'scheduled',
    notes: 'Office commute Monday to Friday. Direct Islamabad Expressway route.',
  },
  {
    id: 'ride-4',
    driver_id: 'driver-3',
    ride_type: 'intra_city',
    start_location: 'Khanna Pul',
    destination: 'NUST H-12 (Gate 2)',
    start_coords: resolveLocationCoords('Khanna Pul'),
    dest_coords: resolveLocationCoords('NUST H-12 (Gate 2)'),
    waypoints: [
      { name: 'Faizabad Interchange', eta: '08:15 AM', coords: resolveLocationCoords('Faizabad Interchange') },
      { name: 'IJP Road / Sector I-10', eta: '08:30 AM', coords: resolveLocationCoords('IJP Road / Sector I-10') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '08:00 AM',
    is_recurring: true,
    total_seats: 3,
    available_seats: 0,
    fare_per_seat: 220,
    status: 'full',
    trip_stage: 'scheduled',
    notes: 'Full for today — check tomorrow morning slot.',
  },
  {
    id: 'ride-5',
    driver_id: 'driver-5',
    ride_type: 'inter_city',
    start_location: 'Islamabad (Faizabad)',
    destination: 'Lahore (Kalma Chowk)',
    start_coords: resolveLocationCoords('Islamabad (Faizabad)'),
    dest_coords: resolveLocationCoords('Lahore (Kalma Chowk)'),
    waypoints: [
      { name: 'Chakri Interchange (M-2)', eta: '02:35 PM', coords: resolveLocationCoords('Chakri Interchange (M-2)') },
      { name: 'Kallar Kahar Rest Area', eta: '03:45 PM', coords: resolveLocationCoords('Kallar Kahar Rest Area') },
      { name: 'Lahore (Thokar Niaz Baig)', eta: '06:00 PM', coords: resolveLocationCoords('Lahore (Thokar Niaz Baig)') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '02:00 PM',
    is_recurring: false,
    total_seats: 3,
    available_seats: 2,
    fare_per_seat: 1900,
    status: 'active',
    trip_stage: 'scheduled',
    notes: 'M-2 Motorway express trip. M-Tag active, no delays.',
  },
  {
    id: 'ride-6',
    driver_id: 'driver-1',
    ride_type: 'intra_city',
    start_location: 'COMSATS Chak Shahzad',
    destination: 'G-11 Markaz',
    start_coords: resolveLocationCoords('COMSATS Chak Shahzad'),
    dest_coords: resolveLocationCoords('G-11 Markaz'),
    waypoints: [
      { name: 'Rawal Dam Chowk', eta: '04:45 PM', coords: resolveLocationCoords('Rawal Dam Chowk') },
      { name: 'Zero Point', eta: '05:00 PM', coords: resolveLocationCoords('Zero Point') },
      { name: 'G-9 Markaz', eta: '05:12 PM', coords: resolveLocationCoords('G-9 Markaz') },
    ],
    ride_date: TODAY_ISO,
    departure_time: '04:30 PM',
    is_recurring: true,
    total_seats: 4,
    available_seats: 2,
    fare_per_seat: 240,
    status: 'active',
    trip_stage: 'driver_on_way',
    stage_updated_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    live_driver_location: {
      lat: 33.6745,
      lng: 73.1332,
      updated_at: new Date(Date.now() - 60 * 1000).toISOString(),
    },
    notes: 'Evening return commute after 4:15 PM lectures.',
  },
  {
    id: 'ride-past-1',
    driver_id: 'driver-2',
    ride_type: 'inter_city',
    start_location: 'Islamabad (Zero Point)',
    destination: 'Abbottabad (Mandian)',
    start_coords: resolveLocationCoords('Islamabad (Zero Point)'),
    dest_coords: resolveLocationCoords('Abbottabad (Mandian)'),
    waypoints: [
      { name: 'Taxila Bypass', eta: '05:35 PM', coords: resolveLocationCoords('Taxila Bypass') },
      { name: 'Havelian Interchange', eta: '06:30 PM', coords: resolveLocationCoords('Havelian Interchange') },
    ],
    ride_date: '2026-11-24',
    departure_time: '05:00 PM',
    is_recurring: false,
    total_seats: 3,
    available_seats: 0,
    fare_per_seat: 850,
    status: 'completed',
    trip_stage: 'completed',
    notes: 'Evening weekend trip back to Abbottabad.',
  },
];

export const bookingsStore: Booking[] = [
  {
    id: 'booking-active-demo-1',
    ride_id: 'ride-6',
    passenger_id: 'user-passenger-1',
    pickup_stop: 'Rawal Dam Chowk',
    pickup_coords: resolveLocationCoords('Rawal Dam Chowk'),
    seats_booked: 1,
    fare_at_booking: 240,
    total_fare_pkr: 240,
    payment_method: 'cash',
    payment_status: 'pending',
    status: 'confirmed',
    ride_pin: '4829',
    live_share_token: '7f4e91c2a3b8d0154c6e8f2a901b3d7e',
    sms_dispatch_status: 'queued_local_sms',
    created_at: new Date().toISOString(),
  },
  {
    id: 'booking-past-1',
    ride_id: 'ride-past-1',
    passenger_id: 'user-passenger-1',
    pickup_stop: 'Islamabad (Zero Point)',
    pickup_coords: resolveLocationCoords('Islamabad (Zero Point)'),
    seats_booked: 1,
    fare_at_booking: 850,
    total_fare_pkr: 850,
    payment_method: 'cash',
    payment_status: 'paid',
    status: 'confirmed',
    ride_pin: '1904',
    pin_verified_at: '2026-11-24T12:02:00Z',
    live_share_token: 'a19c4d7e8b2f30916d5e7a4c2b8f0e13',
    created_at: '2026-11-24T10:15:00Z',
  },
];

export const chatMessagesStore = new Map<string, BookingChatMessage[]>([
  [
    'booking-active-demo-1',
    [
      {
        id: 'msg-seed-1',
        booking_id: 'booking-active-demo-1',
        sender_id: 'driver-1',
        sender_name: 'Hamza Abbasi',
        sender_role: 'driver',
        message: 'Assalam-o-Alaikum Zainab! Your seat from Rawal Dam Chowk at 04:45 PM is confirmed. Please reach 5 mins early.',
        created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
      },
      {
        id: 'msg-seed-2',
        booking_id: 'booking-active-demo-1',
        sender_id: 'user-passenger-1',
        sender_name: 'Zainab Tariq',
        sender_role: 'passenger',
        message: 'Walaikum Assalam! Thank you, I will be at the Rawal Dam Chowk stop at 04:40 PM.',
        created_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
      },
    ],
  ],
]);

export const smsOutboxStore: SmsDispatchRecord[] = [];
export const safetyAlertsStore: SafetyAlertRecord[] = [];

export const notificationsStore: AppNotification[] = [
  {
    id: 'notif-driver-demo-sms',
    user_id: 'driver-1',
    ride_id: 'ride-6',
    booking_id: 'booking-active-demo-1',
    type: 'sms_booking_alert',
    title: 'Seat Confirmed · Zainab Tariq (1 seat)',
    message:
      'Zainab Tariq confirmed 1 seat from Rawal Dam Chowk on your COMSATS Chak Shahzad → G-11 Markaz ride (04:30 PM). Direct in-app chat & phone number unlocked.',
    sms_preview:
      'SMS Alert to +92 300 9514208: RouteMate — Zainab Tariq confirmed 1 seat at Rawal Dam Chowk (PKR 240). Passenger: +92 312 5489210.',
    is_read: false,
    created_at: '12 mins ago',
  },
  {
    id: 'notif-1',
    user_id: 'user-passenger-1',
    ride_id: 'ride-1',
    type: 'ride_reminder',
    title: 'Morning Commute Available',
    message: 'Hamza Abbasi (NUTECH Faculty) departs Alipur Farash at 07:30 AM with 2/4 seats left.',
    is_read: false,
    created_at: '10 mins ago',
  },
  {
    id: 'notif-2',
    user_id: 'user-passenger-1',
    ride_id: 'ride-4',
    type: 'car_full',
    title: 'Car Full — Khanna Pul to NUST H-12',
    message: 'Bilal Qureshi’s 08:00 AM Suzuki Alto is now Car Full (0/3 seats left).',
    is_read: true,
    created_at: '1 hour ago',
  },
];

export const documentsStore = new Map<string, PrivateDocumentRecord>();
export const otpChallengesStore = new Map<string, OtpChallengeRecord>();
export const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export const sessionsStore = new Map<string, { userId: string; expiresAt: number }>();
export const SESSION_COOKIE_NAME = 'rm_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function createSessionToken(userId: string): string {
  const payload = `${userId}.${Date.now()}.${crypto.randomBytes(24).toString('hex')}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('hex');
  const token = `${payload}.${sig}`;
  sessionsStore.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export function extractSessionToken(
  cookieHeader: string | undefined,
  authHeader?: string | undefined
): string | null {
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return parseCookie(cookieHeader, SESSION_COOKIE_NAME);
}

export function getSessionUser(
  cookieHeader: string | undefined,
  authHeader?: string | undefined
): ServerUserRecord | null {
  const token = extractSessionToken(cookieHeader, authHeader);
  if (!token) return null;
  const entry = sessionsStore.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    sessionsStore.delete(token);
    return null;
  }
  return usersStore.find((u) => u.id === entry.userId) ?? null;
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const current = rateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (current.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }
  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
