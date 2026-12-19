import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { resolveLocationCoords } from './src/data/mockData';
import {
  bookingsStore,
  chatMessagesStore,
  checkRateLimit,
  createSessionToken,
  documentsStore,
  extractSessionToken,
  getSessionUser,
  hashOtpCode,
  hashPassword,
  notificationsStore,
  otpChallengesStore,
  PRIVATE_DOCS_DIR,
  ridesStore,
  safetyAlertsStore,
  SESSION_COOKIE_NAME,
  sessionsStore,
  smsOutboxStore,
  TERMS_VERSION,
  toClientUserProfile,
  toDemoAccountPreview,
  toPublicDriverProfile,
  usersStore,
  validateStrongPassword,
  verifyOtpHash,
  verifyPassword,
} from './server/store';
import type {
  AppNotification,
  Booking,
  BookingChatMessage,
  ComplaintCategory,
  DriverDocKind,
  GeoPoint,
  OnlinePaymentChannel,
  PaymentMethod,
  PublicDriverProfile,
  Ride,
  SafetyTrackPayload,
  TripStage,
} from './src/types/routemate';

const PORT = 3000;
const COMPLAINTS_FILE = path.resolve(process.cwd(), 'complaints.json');

interface StoredComplaint {
  id: string;
  ticket_code: string;
  reporter_id: string;
  reporter_name: string;
  reporter_phone: string;
  ride_id?: string;
  driver_name?: string;
  driver_plate?: string;
  route_summary?: string;
  category: ComplaintCategory;
  description: string;
  status: 'received' | 'under_review' | 'resolved';
  created_at: string;
}

const ALLOWED_COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'fare_overcharge',
  'driver_behavior',
  'route_issue',
  'safety_concern',
  'other',
];

const ALLOWED_DOC_KINDS: DriverDocKind[] = [
  'cnic',
  'license',
  'vehicle_card',
  'face_selfie',
];

function readComplaints(): StoredComplaint[] {
  try {
    if (fs.existsSync(COMPLAINTS_FILE)) {
      return JSON.parse(fs.readFileSync(COMPLAINTS_FILE, 'utf-8')) as StoredComplaint[];
    }
  } catch {
    // Fallback to empty array
  }
  return [];
}

function saveComplaints(list: StoredComplaint[]) {
  try {
    fs.writeFileSync(COMPLAINTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments
  }
}

function isHttpsRequest(req: express.Request): boolean {
  const fwdProto = req.headers['x-forwarded-proto'];
  const protoStr = Array.isArray(fwdProto) ? fwdProto[0] : fwdProto;
  return Boolean(
    req.secure ||
      (typeof protoStr === 'string' && protoStr.split(',')[0].trim() === 'https') ||
      process.env.NODE_ENV === 'production'
  );
}

function setSessionCookie(req: express.Request, res: express.Response, token: string) {
  const isHttps = isHttpsRequest(req);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; ${
      isHttps ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax'
    }`
  );
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const isHttps = isHttpsRequest(req);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; ${
      isHttps ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax'
    }; Max-Age=0`
  );
}

function getRequestUser(req: express.Request) {
  return getSessionUser(req.headers.cookie, req.headers.authorization);
}

function buildPublicDriversMap(): Record<string, PublicDriverProfile> {
  const map: Record<string, PublicDriverProfile> = {};
  for (const ride of ridesStore) {
    const driver = usersStore.find((u) => u.id === ride.driver_id);
    if (driver) {
      map[driver.id] = toPublicDriverProfile(driver);
    }
  }
  return map;
}

function detectMimeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return 'application/pdf';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function extFromMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

async function dispatchBookingSms(params: {
  bookingId: string;
  recipientUserId: string;
  recipientPhone: string;
  message: string;
}): Promise<'sent_gateway' | 'queued_local_sms'> {
  const { bookingId, recipientUserId, recipientPhone, message } = params;
  const normalizedPhone = '+' + recipientPhone.replace(/\D/g, '');

  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_SMS_FROM;

  let channel: 'twilio' | 'custom_gateway' | 'in_app_sms_queue' = 'in_app_sms_queue';
  let status: 'sent_gateway' | 'queued_local_sms' = 'queued_local_sms';

  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const form = new URLSearchParams({
        To: normalizedPhone,
        From: twilioFrom,
        Body: message,
      });
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      if (resp.ok) {
        channel = 'twilio';
        status = 'sent_gateway';
      }
    } catch {
      // Fallback to in-app SMS queue without crashing booking
    }
  } else if (process.env.SMS_GATEWAY_URL && process.env.SMS_GATEWAY_API_KEY) {
    try {
      const resp = await fetch(process.env.SMS_GATEWAY_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SMS_GATEWAY_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ to: normalizedPhone, message }),
      });
      if (resp.ok) {
        channel = 'custom_gateway';
        status = 'sent_gateway';
      }
    } catch {
      // Fallback to in-app SMS queue
    }
  }

  smsOutboxStore.unshift({
    id: `sms-${crypto.randomUUID()}`,
    booking_id: bookingId,
    recipient_user_id: recipientUserId,
    recipient_phone: recipientPhone,
    message,
    channel,
    created_at: new Date().toISOString(),
  });

  return status;
}

function isValidGeoPoint(pt: unknown): pt is GeoPoint {
  if (!pt || typeof pt !== 'object') return false;
  const candidate = pt as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === 'number' &&
    typeof candidate.lng === 'number' &&
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lng) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

function checkBookingChatAccess(userId: string, bookingId: string): {
  allowed: boolean;
  statusCode?: number;
  error?: string;
  booking?: Booking;
  ride?: Ride;
  senderRole?: 'driver' | 'passenger';
} {
  const booking = bookingsStore.find((b) => b.id === bookingId);
  if (!booking) {
    return { allowed: false, statusCode: 404, error: 'Booking not found.' };
  }
  if (booking.status !== 'confirmed') {
    return {
      allowed: false,
      statusCode: 403,
      error: 'In-app chat and phone sharing are only available for confirmed bookings.',
    };
  }
  const ride = ridesStore.find((r) => r.id === booking.ride_id);
  if (!ride) {
    return { allowed: false, statusCode: 404, error: 'Associated ride not found.' };
  }
  if (booking.passenger_id === userId) {
    return { allowed: true, booking, ride, senderRole: 'passenger' };
  }
  if (ride.driver_id === userId) {
    return { allowed: true, booking, ride, senderRole: 'driver' };
  }
  return {
    allowed: false,
    statusCode: 403,
    error: 'Forbidden: Only the confirmed passenger and ride driver can access this chat.',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/chat' });
  const chatRooms = new Map<string, Set<WebSocket>>();
  const authedSockets = new Map<WebSocket, string>();
  const processedClientMsgIds = new Map<string, BookingChatMessage>();

  function broadcastRealtimeEvent(eventPayload: Record<string, unknown>) {
    const serialized = JSON.stringify(eventPayload);
    for (const [sock] of authedSockets.entries()) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }

  function broadcastChatMessage(bookingId: string, saved: BookingChatMessage, clientMsgId?: string) {
    const sockets = chatRooms.get(bookingId);
    if (!sockets) return;
    const payload = JSON.stringify({
      type: 'chat:message',
      bookingId,
      message: saved,
      clientMsgId,
    });
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    let user = getSessionUser(req.headers.cookie, req.headers.authorization);
    if (user) authedSockets.set(ws, user.id);

    const joinedRooms = new Set<string>();

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          bookingId?: string;
          message?: string;
          clientMsgId?: string;
          token?: string;
        };

        if (parsed.token && typeof parsed.token === 'string') {
          const tokenUser = getSessionUser(undefined, `Bearer ${parsed.token}`);
          if (tokenUser) {
            user = tokenUser;
            authedSockets.set(ws, tokenUser.id);
          }
        }

        if (parsed.type === 'chat:auth') {
          if (!user) {
            ws.send(JSON.stringify({ type: 'chat:error', error: 'Authentication required.' }));
          } else {
            authedSockets.set(ws, user.id);
            ws.send(JSON.stringify({ type: 'chat:ready', userId: user.id }));
          }
          return;
        }

        if (!user) {
          ws.send(JSON.stringify({ type: 'chat:error', error: 'Authentication required.' }));
          return;
        }

        if (!parsed.bookingId || typeof parsed.bookingId !== 'string') return;
        const access = checkBookingChatAccess(user.id, parsed.bookingId);
        if (!access.allowed || !access.booking || !access.ride || !access.senderRole) {
          ws.send(JSON.stringify({ type: 'chat:error', error: access.error ?? 'Access denied.' }));
          return;
        }

        if (parsed.type === 'chat:join') {
          let room = chatRooms.get(parsed.bookingId);
          if (!room) {
            room = new Set();
            chatRooms.set(parsed.bookingId, room);
          }
          room.add(ws);
          joinedRooms.add(parsed.bookingId);
          const history = chatMessagesStore.get(parsed.bookingId) ?? [];
          ws.send(
            JSON.stringify({
              type: 'chat:history',
              bookingId: parsed.bookingId,
              messages: history,
            })
          );
          return;
        }

        if (parsed.type === 'chat:send') {
          const text = typeof parsed.message === 'string' ? parsed.message.trim() : '';
          if (text.length === 0 || text.length > 800) {
            ws.send(
              JSON.stringify({
                type: 'chat:error',
                error: 'Message must be between 1 and 800 characters.',
              })
            );
            return;
          }

          const dedupKey = parsed.clientMsgId
            ? `${parsed.bookingId}:${user.id}:${parsed.clientMsgId}`
            : null;
          if (dedupKey && processedClientMsgIds.has(dedupKey)) {
            const existing = processedClientMsgIds.get(dedupKey)!;
            ws.send(
              JSON.stringify({
                type: 'chat:message',
                bookingId: parsed.bookingId,
                message: existing,
                clientMsgId: parsed.clientMsgId,
              })
            );
            return;
          }

          const saved: BookingChatMessage = {
            id: `msg-${crypto.randomUUID()}`,
            booking_id: parsed.bookingId,
            sender_id: user.id,
            sender_name: user.full_name,
            sender_role: access.senderRole,
            message: text,
            created_at: new Date().toISOString(),
          };
          const list = chatMessagesStore.get(parsed.bookingId) ?? [];
          list.push(saved);
          chatMessagesStore.set(parsed.bookingId, list);
          if (dedupKey) processedClientMsgIds.set(dedupKey, saved);

          broadcastChatMessage(parsed.bookingId, saved, parsed.clientMsgId);
        }
      } catch {
        // Ignore malformed WS frames
      }
    });

    ws.on('close', () => {
      authedSockets.delete(ws);
      for (const roomId of joinedRooms) {
        chatRooms.get(roomId)?.delete(ws);
      }
    });
  });

  // Public demo account previews (strictly NO phone numbers, NO admin accounts)
  app.get('/api/demo-accounts', (_req, res) => {
    res.json({
      accounts: usersStore
        .filter((u) => u.id === 'user-passenger-1' || u.id === 'driver-1')
        .map(toDemoAccountPreview),
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const token = extractSessionToken(req.headers.cookie, req.headers.authorization);
    res.json({ user: toClientUserProfile(user), sessionToken: token });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    const { accountId } = req.body as { accountId?: string };
    if (accountId !== 'user-passenger-1' && accountId !== 'driver-1') {
      res.status(403).json({ error: 'Demo login is restricted to demo commuter accounts.' });
      return;
    }
    const user = usersStore.find((u) => u.id === accountId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const token = createSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ user: toClientUserProfile(user), sessionToken: token });
  });

  app.post('/api/auth/login', (req, res) => {
    const { phoneDigits, password } = req.body as {
      phoneDigits?: string;
      password?: string;
    };
    const clean = (phoneDigits ?? '').replace(/\D/g, '');
    const clientIp = req.ip || 'unknown';
    const rl = checkRateLimit(`login:${clientIp}:${clean}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Too many login attempts. Please retry in ${rl.retryAfterSec} seconds.`,
      });
      return;
    }

    if (clean.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit +92 phone number.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Enter your password.' });
      return;
    }

    const normalized = `92${clean}`;
    const user = usersStore.find((u) => u.phone_whatsapp.replace(/\D/g, '') === normalized);
    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid mobile number or password.' });
      return;
    }

    const token = createSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ user: toClientUserProfile(user), sessionToken: token });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = req.body as {
      full_name?: string;
      phoneDigits?: string;
      password?: string;
      avatar_url?: string;
      org_badge?: string;
      apply_as_driver?: boolean;
      car_model?: string;
      car_color?: string;
      plate_number?: string;
      accepted_terms?: boolean;
    };

    const clientIp = req.ip || 'unknown';
    const rl = checkRateLimit(`register:${clientIp}`, 12, 15 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many registration attempts. Please try later.' });
      return;
    }

    if (body.accepted_terms !== true) {
      res.status(400).json({
        error: 'You must read and accept the RouteMate Terms & Conditions to register.',
      });
      return;
    }

    const fullName = body.full_name?.trim() ?? '';
    const cleanPhone = (body.phoneDigits ?? '').replace(/\D/g, '');
    const password = body.password ?? '';

    if (fullName.length < 3 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 3 and 80 characters.' });
      return;
    }
    if (cleanPhone.length !== 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number after +92.' });
      return;
    }

    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.errors[0] });
      return;
    }

    const normalized = `92${cleanPhone}`;
    const duplicatePhone = usersStore.some(
      (u) => u.phone_whatsapp.replace(/\D/g, '') === normalized
    );
    if (duplicatePhone) {
      res.status(409).json({ error: 'An account with this +92 number already exists.' });
      return;
    }

    const applyDriver = Boolean(body.apply_as_driver);
    if (applyDriver) {
      if (!body.car_model?.trim() || !body.car_color?.trim() || !body.plate_number?.trim()) {
        res.status(400).json({
          error: 'Driver application requires Car Model, Car Color, and Number Plate.',
        });
        return;
      }
    }

    const formattedPhone = `+92 ${cleanPhone.slice(0, 3)} ${cleanPhone.slice(3, 10)}`;

    const created = {
      id: `user-${crypto.randomUUID()}`,
      full_name: fullName,
      phone_whatsapp: formattedPhone,
      phone_verified: false,
      avatar_url:
        typeof body.avatar_url === 'string' && body.avatar_url.startsWith('data:image/')
          ? body.avatar_url
          : undefined,
      is_verified: false,
      org_badge: body.org_badge?.trim().slice(0, 40) || undefined,
      role: 'passenger' as const,
      driver_verification_status: applyDriver ? ('pending' as const) : ('none' as const),
      car_model: applyDriver ? body.car_model?.trim().slice(0, 60) : undefined,
      car_color: applyDriver ? body.car_color?.trim().slice(0, 30) : undefined,
      plate_number: applyDriver
        ? body.plate_number?.trim().toUpperCase().slice(0, 16)
        : undefined,
      cnic_verified: false,
      license_verified: false,
      vehicle_card_verified: false,
      face_verified: false,
      terms_accepted_at: new Date().toISOString(),
      terms_version: TERMS_VERSION,
      wallet_balance_pkr: 0,
      rating: 5.0,
      total_ratings: 0,
      password_hash: hashPassword(password),
    };

    usersStore.unshift(created);
    const token = createSessionToken(created.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: toClientUserProfile(created), sessionToken: token });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractSessionToken(req.headers.cookie, req.headers.authorization);
    if (token) sessionsStore.delete(token);
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  // Server-side OTP with 5-min expiry, 5 attempt limit, and rate limiting
  app.post('/api/auth/otp/request', async (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const phoneNorm = user.phone_whatsapp.replace(/\D/g, '');
    const cooldown = checkRateLimit(`otp-cd:${user.id}`, 1, 60 * 1000);
    if (!cooldown.allowed) {
      res.status(429).json({
        error: `Please wait ${cooldown.retryAfterSec}s before requesting another OTP.`,
      });
      return;
    }

    const windowRl = checkRateLimit(`otp-win:${user.id}`, 5, 15 * 60 * 1000);
    if (!windowRl.allowed) {
      res.status(429).json({
        error: 'Too many OTP requests. Please try again in 15 minutes.',
      });
      return;
    }

    const otpCode = crypto.randomInt(100000, 1000000).toString();
    otpChallengesStore.set(phoneNorm, {
      phone_normalized: phoneNorm,
      user_id: user.id,
      code_hash: hashOtpCode(phoneNorm, otpCode),
      expires_at: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      locked: false,
    });

    const twilioSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom = process.env.TWILIO_SMS_FROM;
    let providerConfigured = false;
    if (twilioSid && twilioToken && twilioFrom) {
      providerConfigured = true;
      try {
        const form = new URLSearchParams({
          To: `+${phoneNorm}`,
          From: twilioFrom,
          Body: `Your RouteMate verification code is ${otpCode}. Expires in 5 minutes.`,
        });
        const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
      } catch {
        res.status(502).json({ error: 'SMS delivery service temporarily unavailable.' });
        return;
      }
    }

    res.json({
      success: true,
      expiresInSeconds: 300,
      providerConfigured,
    });
  });

  app.post('/api/auth/otp/verify', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const { code } = req.body as { code?: string };
    const cleanCode = (code ?? '').replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      res.status(400).json({ error: 'Enter the 6-digit OTP code.' });
      return;
    }

    const phoneNorm = user.phone_whatsapp.replace(/\D/g, '');
    const challenge = otpChallengesStore.get(phoneNorm);
    if (!challenge || challenge.user_id !== user.id) {
      res.status(400).json({ error: 'No active OTP challenge. Please request a new code.' });
      return;
    }
    if (challenge.locked || challenge.attempts >= 5) {
      otpChallengesStore.delete(phoneNorm);
      res.status(429).json({ error: 'OTP locked due to too many failed attempts. Request a new code.' });
      return;
    }
    if (Date.now() > challenge.expires_at) {
      otpChallengesStore.delete(phoneNorm);
      res.status(400).json({ error: 'OTP has expired. Request a new code.' });
      return;
    }

    if (!verifyOtpHash(phoneNorm, cleanCode, challenge.code_hash)) {
      challenge.attempts += 1;
      if (challenge.attempts >= 5) {
        challenge.locked = true;
      }
      res.status(401).json({
        error: `Invalid OTP. ${Math.max(0, 5 - challenge.attempts)} attempt(s) remaining.`,
      });
      return;
    }

    otpChallengesStore.delete(phoneNorm);
    user.phone_verified = true;
    res.json({ success: true, user: toClientUserProfile(user) });
  });

  // Private Driver KYC uploads: CNIC, Driving License, Vehicle Card, Face Selfie
  app.post('/api/documents/upload', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to upload verification documents.' });
      return;
    }

    const { docKind, fileName, dataBase64 } = req.body as {
      docKind?: DriverDocKind;
      fileName?: string;
      dataBase64?: string;
    };

    if (!docKind || !ALLOWED_DOC_KINDS.includes(docKind)) {
      res.status(400).json({ error: 'Invalid document type.' });
      return;
    }
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      res.status(400).json({ error: 'Document file data is required.' });
      return;
    }

    const stripped = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Document must be between 1 byte and 5 MB.' });
      return;
    }

    const detectedMime = detectMimeByMagicBytes(buffer);
    if (!detectedMime) {
      res.status(400).json({ error: 'Only JPG, PNG, WebP, or PDF documents are allowed.' });
      return;
    }
    if (docKind === 'face_selfie' && detectedMime === 'application/pdf') {
      res.status(400).json({ error: 'Face verification selfie must be a photo (JPG, PNG, or WebP).' });
      return;
    }

    const docId = `doc-${crypto.randomUUID()}`;
    const ext = extFromMime(detectedMime);
    const storageFilename = `${docId}.${ext}`;
    const destPath = path.join(PRIVATE_DOCS_DIR, storageFilename);

    try {
      fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
      fs.writeFileSync(destPath, buffer);
    } catch {
      res.status(500).json({ error: 'Could not store document safely.' });
      return;
    }

    const safeOriginalName = path.basename(fileName || `${docKind}.${ext}`).slice(0, 100);
    documentsStore.set(docId, {
      id: docId,
      owner_id: user.id,
      doc_kind: docKind,
      original_name: safeOriginalName,
      mime_type: detectedMime,
      storage_filename: storageFilename,
      size_bytes: buffer.length,
      created_at: new Date().toISOString(),
    });

    if (docKind === 'cnic') {
      user.cnic_doc_id = docId;
      user.cnic_file_name = safeOriginalName;
      user.cnic_verified = false;
    } else if (docKind === 'license') {
      user.license_doc_id = docId;
      user.license_file_name = safeOriginalName;
      user.license_verified = false;
    } else if (docKind === 'vehicle_card') {
      user.vehicle_card_doc_id = docId;
      user.vehicle_card_file_name = safeOriginalName;
      user.vehicle_card_verified = false;
    } else if (docKind === 'face_selfie') {
      user.face_selfie_doc_id = docId;
      user.face_selfie_file_name = safeOriginalName;
      user.face_verified = false;
    }

    res.status(201).json({
      docId,
      user: toClientUserProfile(user),
    });
  });

  // Private document retrieval — strictly owner OR admin with canonical path confinement
  app.get('/api/documents/:docId', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const doc = documentsStore.get(req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (doc.owner_id !== user.id && user.role !== 'admin') {
      res.status(403).json({
        error: 'Forbidden: Only the document owner or an admin can view this file.',
      });
      return;
    }

    const resolvedBase = path.resolve(PRIVATE_DOCS_DIR) + path.sep;
    const resolvedFile = path.resolve(PRIVATE_DOCS_DIR, doc.storage_filename);
    if (!resolvedFile.startsWith(resolvedBase) || !fs.existsSync(resolvedFile)) {
      res.status(404).json({ error: 'Document file missing.' });
      return;
    }

    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${doc.original_name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    fs.createReadStream(resolvedFile).pipe(res);
  });

  // Public ride listings — driver profiles stripped of phone_whatsapp & private KYC doc IDs
  app.get('/api/rides', (_req, res) => {
    res.json({
      rides: ridesStore,
      driversById: buildPublicDriversMap(),
    });
  });

  // Post Ride — server-side check: only verified drivers with ALL 4 approved KYC items can post
  app.post('/api/rides', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    if (
      user.role !== 'driver_and_passenger' ||
      !user.is_verified ||
      !user.cnic_verified ||
      !user.license_verified ||
      !user.vehicle_card_verified ||
      !user.face_verified
    ) {
      res.status(403).json({
        error:
          'Only admin-verified drivers with approved CNIC, License, Vehicle Card, and Face Verification can offer rides.',
      });
      return;
    }

    const body = req.body as Partial<Ride> & { driverName?: string };
    if (typeof body.driverName === 'string' && body.driverName.trim().length >= 3) {
      user.full_name = body.driverName.trim().slice(0, 80);
    }
    if (!body.start_location?.trim() || !body.destination?.trim()) {
      res.status(400).json({ error: 'Start location and destination are required.' });
      return;
    }

    const seatsInt = Math.trunc(Number(body.total_seats));
    const fareInt = Math.trunc(Number(body.fare_per_seat));
    if (!Number.isFinite(seatsInt) || seatsInt < 1 || seatsInt > 4) {
      res.status(400).json({ error: 'Total seats must be between 1 and 4.' });
      return;
    }
    if (!Number.isFinite(fareInt) || fareInt < 50 || fareInt > 50000) {
      res.status(400).json({ error: 'Fare per seat must be between PKR 50 and PKR 50,000.' });
      return;
    }

    const cleanWaypoints = Array.isArray(body.waypoints)
      ? body.waypoints
          .filter((w) => w && typeof w.name === 'string' && w.name.trim().length > 0)
          .slice(0, 10)
          .map((w) => ({
            name: w.name.trim().slice(0, 80),
            eta: typeof w.eta === 'string' ? w.eta.trim().slice(0, 20) : 'TBD',
            coords: isValidGeoPoint(w.coords)
              ? { lat: w.coords.lat, lng: w.coords.lng }
              : resolveLocationCoords(w.name.trim()),
          }))
      : [];

    const startLoc = body.start_location.trim().slice(0, 100);
    const destLoc = body.destination.trim().slice(0, 100);

    const newRide: Ride = {
      id: `ride-${crypto.randomUUID()}`,
      driver_id: user.id,
      ride_type: body.ride_type === 'inter_city' ? 'inter_city' : 'intra_city',
      start_location: startLoc,
      destination: destLoc,
      start_coords: isValidGeoPoint(body.start_coords)
        ? { lat: body.start_coords.lat, lng: body.start_coords.lng }
        : resolveLocationCoords(startLoc),
      dest_coords: isValidGeoPoint(body.dest_coords)
        ? { lat: body.dest_coords.lat, lng: body.dest_coords.lng }
        : resolveLocationCoords(destLoc),
      waypoints: cleanWaypoints,
      ride_date:
        typeof body.ride_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.ride_date)
          ? body.ride_date
          : new Date().toISOString().split('T')[0],
      departure_time:
        typeof body.departure_time === 'string' && body.departure_time.trim()
          ? body.departure_time.trim().slice(0, 20)
          : '08:00 AM',
      is_recurring: Boolean(body.is_recurring),
      total_seats: seatsInt,
      available_seats: seatsInt,
      fare_per_seat: fareInt,
      status: 'active',
      trip_stage: 'scheduled',
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) || undefined : undefined,
    };
    ridesStore.unshift(newRide);

    const notif: AppNotification = {
      id: `notif-${crypto.randomUUID()}`,
      user_id: user.id,
      ride_id: newRide.id,
      type: 'ride_reminder',
      title: 'Ride Published Live',
      message: `Your ${newRide.start_location} → ${newRide.destination} ride (${newRide.departure_time}) with ${newRide.total_seats} seats is now visible to commuters.`,
      is_read: false,
      created_at: 'Just now',
    };
    notificationsStore.unshift(notif);

    res.status(201).json({
      ride: newRide,
      driver: toPublicDriverProfile(user),
      notification: notif,
    });
  });

  app.patch('/api/rides/:id', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const idx = ridesStore.findIndex((r) => r.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Ride not found.' });
      return;
    }
    const ride = ridesStore[idx];
    if (ride.driver_id !== user.id && user.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const hasConfirmedBookings = bookingsStore.some(
      (b) => b.ride_id === ride.id && b.status === 'confirmed'
    );
    const body = req.body as Partial<Ride>;
    if (
      hasConfirmedBookings &&
      (body.fare_per_seat !== undefined || body.total_seats !== undefined)
    ) {
      res.status(409).json({
        error: 'Fare and seat count cannot be modified after passengers have confirmed bookings.',
      });
      return;
    }

    const updatedFare =
      body.fare_per_seat !== undefined
        ? Math.max(50, Math.min(50000, Math.trunc(Number(body.fare_per_seat))))
        : ride.fare_per_seat;

    ridesStore[idx] = {
      ...ride,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : ride.notes,
      fare_per_seat: updatedFare,
      status: body.status === 'completed' ? 'completed' : ride.status,
    };

    res.json({ ride: ridesStore[idx] });
  });

  // Authenticated My Rides + Driver Confirmed Seats Hub (mutual phone revealed ONLY when confirmed)
  app.get('/api/my-rides', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const myBookings = bookingsStore
      .filter((b) => b.passenger_id === user.id)
      .map((b) => {
        if (b.status !== 'confirmed') {
          const { driver_phone: _omit, passenger_phone: _omit2, ...rest } = b;
          return rest;
        }
        const ride = ridesStore.find((r) => r.id === b.ride_id);
        const driver = ride ? usersStore.find((u) => u.id === ride.driver_id) : undefined;
        return {
          ...b,
          driver_phone: driver?.phone_whatsapp,
        };
      });

    const myRideIds = new Set(
      ridesStore.filter((r) => r.driver_id === user.id).map((r) => r.id)
    );

    const driverBookings = bookingsStore
      .filter((b) => myRideIds.has(b.ride_id))
      .map((b) => {
        const passenger = usersStore.find((u) => u.id === b.passenger_id);
        const { ride_pin: _omitPin, live_share_token: _omitToken, ...safeBooking } = b;
        if (b.status !== 'confirmed') {
          const { driver_phone: _omit, passenger_phone: _omit2, ...rest } = safeBooking;
          return {
            ...rest,
            passenger_name: passenger?.full_name ?? 'Passenger',
            passenger_avatar: passenger?.avatar_url,
          };
        }
        return {
          ...safeBooking,
          driver_phone: user.phone_whatsapp,
          passenger_phone: passenger?.phone_whatsapp,
          passenger_name: passenger?.full_name ?? 'Passenger',
          passenger_avatar: passenger?.avatar_url,
        };
      });

    res.json({ bookings: myBookings, driverBookings });
  });

  // Atomic seat booking + SMS Alert + Driver Profile Hub + In-App Chat Unlock + Mutual Phone Reveal
  app.post('/api/bookings', async (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to book a seat.' });
      return;
    }

    const {
      rideId,
      pickupStop,
      pickupCoords,
      seatsBooked,
      paymentMethod,
      paymentChannel,
      paymentReference,
      passengerName,
    } = req.body as {
      rideId?: string;
      pickupStop?: string;
      pickupCoords?: GeoPoint;
      seatsBooked?: number;
      paymentMethod?: PaymentMethod;
      paymentChannel?: OnlinePaymentChannel;
      paymentReference?: string;
      passengerName?: string;
    };

    if (typeof passengerName === 'string' && passengerName.trim().length >= 3) {
      user.full_name = passengerName.trim().slice(0, 80);
    }

    const rideIndex = ridesStore.findIndex((r) => r.id === rideId);
    const targetRide = rideIndex >= 0 ? ridesStore[rideIndex] : null;
    const requestedSeats = Math.trunc(Number(seatsBooked) || 0);

    if (!Number.isFinite(requestedSeats) || requestedSeats < 1 || requestedSeats > 4) {
      res.status(400).json({ error: 'Requested seats must be between 1 and 4.' });
      return;
    }

    if (
      !targetRide ||
      targetRide.status !== 'active' ||
      targetRide.available_seats <= 0 ||
      targetRide.available_seats < requestedSeats
    ) {
      res.status(409).json({ error: 'Car Full: Not enough seats remaining on this ride.' });
      return;
    }

    if (targetRide.driver_id === user.id) {
      res.status(400).json({ error: 'Drivers cannot book a seat on their own ride.' });
      return;
    }

    const duplicate = bookingsStore.find(
      (b) => b.ride_id === targetRide.id && b.passenger_id === user.id && b.status === 'confirmed'
    );
    if (duplicate) {
      res.status(409).json({ error: 'You already have a confirmed seat on this ride.' });
      return;
    }

    const driver = usersStore.find((u) => u.id === targetRide.driver_id);
    if (!driver) {
      res.status(404).json({ error: 'Ride driver not found.' });
      return;
    }

    const fareAtBooking = targetRide.fare_per_seat;
    const totalFarePkr = fareAtBooking * requestedSeats;
    const method: PaymentMethod =
      paymentMethod === 'wallet'
        ? 'wallet'
        : paymentMethod === 'online'
        ? 'online'
        : 'cash';

    const resolvedChannel: OnlinePaymentChannel | undefined =
      method === 'online'
        ? paymentChannel === 'easypaisa'
          ? 'easypaisa'
          : paymentChannel === 'bank_raast'
          ? 'bank_raast'
          : 'jazzcash'
        : undefined;
    const cleanRef =
      method === 'online' && typeof paymentReference === 'string'
        ? paymentReference.trim().slice(0, 60) || undefined
        : undefined;

    if (method === 'wallet') {
      if (user.wallet_balance_pkr < totalFarePkr) {
        res.status(402).json({
          error: `Insufficient wallet balance (PKR ${user.wallet_balance_pkr.toLocaleString()} available, PKR ${totalFarePkr.toLocaleString()} required).`,
        });
        return;
      }
      user.wallet_balance_pkr -= totalFarePkr;
      driver.wallet_balance_pkr += totalFarePkr;
    }

    const nextAvailable = Math.max(0, targetRide.available_seats - requestedSeats);
    const nextStatus = nextAvailable === 0 ? 'full' : targetRide.status;
    ridesStore[rideIndex] = {
      ...targetRide,
      available_seats: nextAvailable,
      status: nextStatus,
    };

    const stopLabel = (pickupStop || targetRide.start_location).trim().slice(0, 100);
    const resolvedPickupCoords = isValidGeoPoint(pickupCoords)
      ? { lat: pickupCoords.lat, lng: pickupCoords.lng }
      : resolveLocationCoords(stopLabel, targetRide.start_coords ?? { lat: 33.6844, lng: 73.0479 });
    const bookingId = `booking-${crypto.randomUUID()}`;
    const ridePin = String(crypto.randomInt(1000, 10000));
    const liveShareToken = crypto.randomBytes(16).toString('hex');

    const payLabel =
      method === 'wallet'
        ? 'RouteMate Wallet (Paid)'
        : method === 'online'
        ? `Online (${resolvedChannel?.toUpperCase()}${cleanRef ? ` Ref: ${cleanRef}` : ''})`
        : 'Cash to Driver';

    const smsBody = `RouteMate Seat Confirmed: ${user.full_name} booked ${requestedSeats} seat(s) from ${stopLabel} (${targetRide.start_location} -> ${targetRide.destination}, ${targetRide.departure_time}). Fare: PKR ${totalFarePkr} (${payLabel}). Passenger Mobile: ${user.phone_whatsapp}. Open RouteMate Driver Profile to chat.`;
    const smsDispatchStatus = await dispatchBookingSms({
      bookingId,
      recipientUserId: driver.id,
      recipientPhone: driver.phone_whatsapp,
      message: smsBody,
    });

    const newBooking: Booking = {
      id: bookingId,
      ride_id: targetRide.id,
      passenger_id: user.id,
      pickup_stop: stopLabel,
      pickup_coords: resolvedPickupCoords,
      seats_booked: requestedSeats,
      fare_at_booking: fareAtBooking,
      total_fare_pkr: totalFarePkr,
      payment_method: method,
      payment_channel: resolvedChannel,
      payment_reference: cleanRef,
      payment_status: method === 'wallet' ? 'paid' : 'pending',
      status: 'confirmed',
      created_at: new Date().toISOString(),
      ride_pin: ridePin,
      live_share_token: liveShareToken,
      driver_phone: driver.phone_whatsapp,
      passenger_phone: user.phone_whatsapp,
      passenger_name: user.full_name,
      passenger_avatar: user.avatar_url,
      sms_dispatch_status: smsDispatchStatus,
    };
    bookingsStore.unshift(newBooking);

    // Seed an automatic system welcome message in the booking's in-app chat room
    chatMessagesStore.set(bookingId, [
      {
        id: `msg-${crypto.randomUUID()}`,
        booking_id: bookingId,
        sender_id: user.id,
        sender_name: user.full_name,
        sender_role: 'passenger',
        message: `Assalam-o-Alaikum ${driver.full_name}, I have confirmed ${requestedSeats} seat(s) from ${stopLabel}.`,
        created_at: new Date().toISOString(),
      },
    ]);

    const passengerNotifications: AppNotification[] = [
      {
        id: `notif-${crypto.randomUUID()}`,
        user_id: user.id,
        ride_id: targetRide.id,
        booking_id: bookingId,
        type: 'booking_confirmed',
        title: `Seat Confirmed · ${targetRide.start_location} → ${targetRide.destination}`,
        message: `You booked ${requestedSeats} seat(s) from ${stopLabel} with ${driver.full_name} at ${targetRide.departure_time} (PKR ${totalFarePkr.toLocaleString()}). Driver mobile (${driver.phone_whatsapp}) & in-app chat are now unlocked.`,
        sms_preview: `Driver SMS Alert (${driver.phone_whatsapp}): Seat confirmed & added to ${driver.full_name}'s Driver Profile.`,
        is_read: false,
        created_at: 'Just now',
      },
    ];

    // Notification directly for the driver (and visible in Driver Profile -> Seat Confirmed)
    const driverNotifications: AppNotification[] = [
      {
        id: `notif-${crypto.randomUUID()}`,
        user_id: driver.id,
        ride_id: targetRide.id,
        booking_id: bookingId,
        type: 'sms_booking_alert',
        title: `Seat Confirmed · ${user.full_name} (${requestedSeats} seat${requestedSeats > 1 ? 's' : ''})`,
        message: `${user.full_name} confirmed ${requestedSeats} seat(s) at ${stopLabel}. Passenger mobile (${user.phone_whatsapp}) and live in-app chat are unlocked in your Driver Profile.`,
        sms_preview: smsBody,
        is_read: false,
        created_at: 'Just now',
      },
    ];

    if (nextAvailable === 0) {
      passengerNotifications.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: user.id,
        ride_id: targetRide.id,
        type: 'car_full',
        title: 'Car Full!',
        message: `${driver.full_name}'s ${targetRide.departure_time} ride (${targetRide.start_location} → ${targetRide.destination}) has reached 0 seats left.`,
        is_read: false,
        created_at: 'Just now',
      });
      driverNotifications.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: driver.id,
        ride_id: targetRide.id,
        type: 'car_full',
        title: 'Your Car Is Full!',
        message: `All ${targetRide.total_seats} seats on ${targetRide.start_location} → ${targetRide.destination} (${targetRide.departure_time}) are confirmed.`,
        is_read: false,
        created_at: 'Just now',
      });
    }

    notificationsStore.unshift(...passengerNotifications, ...driverNotifications);

    res.status(201).json({
      booking: newBooking,
      ride: ridesStore[rideIndex],
      notifications: passengerNotifications,
      wallet_balance_pkr: user.wallet_balance_pkr,
    });
  });

  app.post('/api/bookings/:id/cancel', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const bookingIdx = bookingsStore.findIndex(
      (b) => b.id === req.params.id && b.passenger_id === user.id
    );
    const booking = bookingIdx >= 0 ? bookingsStore[bookingIdx] : null;
    if (!booking || booking.status === 'cancelled') {
      res.status(404).json({ error: 'Active booking not found.' });
      return;
    }

    const rideIdx = ridesStore.findIndex((r) => r.id === booking.ride_id);
    const ride = rideIdx >= 0 ? ridesStore[rideIdx] : null;
    if (ride && ride.status === 'completed') {
      res.status(400).json({ error: 'Completed rides cannot be cancelled.' });
      return;
    }

    let nextPaymentStatus = booking.payment_status;
    if (booking.payment_method === 'wallet' && booking.payment_status === 'paid' && ride) {
      const driver = usersStore.find((u) => u.id === ride.driver_id);
      user.wallet_balance_pkr += booking.total_fare_pkr;
      if (driver) {
        driver.wallet_balance_pkr = Math.max(0, driver.wallet_balance_pkr - booking.total_fare_pkr);
      }
      nextPaymentStatus = 'refunded';
    }

    bookingsStore[bookingIdx] = {
      ...booking,
      status: 'cancelled',
      payment_status: nextPaymentStatus,
      driver_phone: undefined,
      passenger_phone: undefined,
    };

    if (rideIdx >= 0 && ride) {
      const restored = Math.min(ride.total_seats, ride.available_seats + booking.seats_booked);
      ridesStore[rideIdx] = {
        ...ride,
        available_seats: restored,
        status: ride.status === 'full' && restored > 0 ? 'active' : ride.status,
      };
    }

    const notif: AppNotification = {
      id: `notif-${crypto.randomUUID()}`,
      user_id: user.id,
      ride_id: booking.ride_id,
      type: 'booking_cancelled',
      title: 'Seat Cancelled',
      message: `Your seat reservation from ${booking.pickup_stop} was cancelled${
        nextPaymentStatus === 'refunded'
          ? ` and PKR ${booking.total_fare_pkr.toLocaleString()} was refunded to your wallet.`
          : ' and released back to the ride pool.'
      }`,
      is_read: false,
      created_at: 'Just now',
    };
    notificationsStore.unshift(notif);

    if (ride) {
      notificationsStore.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: ride.driver_id,
        ride_id: booking.ride_id,
        type: 'booking_cancelled',
        title: 'Seat Released by Passenger',
        message: `${user.full_name} cancelled ${booking.seats_booked} seat(s) from ${booking.pickup_stop}. Phone & chat access closed.`,
        is_read: false,
        created_at: 'Just now',
      });
    }

    res.json({
      booking: bookingsStore[bookingIdx],
      ride: rideIdx >= 0 ? ridesStore[rideIdx] : null,
      notification: notif,
      wallet_balance_pkr: user.wallet_balance_pkr,
    });
  });

  // In-app chat REST endpoints (strictly confirmed booking participants only)
  app.get('/api/bookings/:id/messages', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const access = checkBookingChatAccess(user.id, req.params.id);
    if (!access.allowed || !access.booking || !access.ride) {
      res.status(access.statusCode ?? 403).json({ error: access.error ?? 'Access denied.' });
      return;
    }

    const driver = usersStore.find((u) => u.id === access.ride!.driver_id);
    const passenger = usersStore.find((u) => u.id === access.booking!.passenger_id);
    const messages = chatMessagesStore.get(access.booking.id) ?? [];

    res.json({
      messages,
      driverPhone: driver?.phone_whatsapp,
      passengerPhone: passenger?.phone_whatsapp,
      counterpartName:
        access.senderRole === 'driver'
          ? passenger?.full_name ?? 'Passenger'
          : driver?.full_name ?? 'Driver',
      counterpartPhone:
        access.senderRole === 'driver'
          ? passenger?.phone_whatsapp
          : driver?.phone_whatsapp,
    });
  });

  app.post('/api/bookings/:id/messages', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const access = checkBookingChatAccess(user.id, req.params.id);
    if (!access.allowed || !access.booking || !access.senderRole) {
      res.status(access.statusCode ?? 403).json({ error: access.error ?? 'Access denied.' });
      return;
    }

    const { message, clientMsgId } = req.body as { message?: string; clientMsgId?: string };
    const cleanText = typeof message === 'string' ? message.trim() : '';
    if (!cleanText || cleanText.length > 800) {
      res.status(400).json({ error: 'Message must be between 1 and 800 characters.' });
      return;
    }

    const dedupKey = clientMsgId ? `${access.booking.id}:${user.id}:${clientMsgId}` : null;
    if (dedupKey && processedClientMsgIds.has(dedupKey)) {
      res.json({ message: processedClientMsgIds.get(dedupKey) });
      return;
    }

    const saved: BookingChatMessage = {
      id: `msg-${crypto.randomUUID()}`,
      booking_id: access.booking.id,
      sender_id: user.id,
      sender_name: user.full_name,
      sender_role: access.senderRole,
      message: cleanText,
      created_at: new Date().toISOString(),
    };
    const list = chatMessagesStore.get(access.booking.id) ?? [];
    list.push(saved);
    chatMessagesStore.set(access.booking.id, list);
    if (dedupKey) processedClientMsgIds.set(dedupKey, saved);

    broadcastChatMessage(access.booking.id, saved, clientMsgId);
    res.status(201).json({ message: saved });
  });

  // Reviews: ONLY allowed by passenger who confirmed & completed that ride, ONE review per ride
  app.post('/api/ratings', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const { bookingId, stars, comment } = req.body as {
      bookingId?: string;
      stars?: number;
      comment?: string;
    };

    const bIdx = bookingsStore.findIndex(
      (b) => b.id === bookingId && b.passenger_id === user.id
    );
    if (bIdx < 0) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const booking = bookingsStore[bIdx];
    if (booking.status !== 'confirmed') {
      res.status(400).json({ error: 'Cancelled bookings cannot be reviewed.' });
      return;
    }

    const ride = ridesStore.find((r) => r.id === booking.ride_id);
    if (!ride || ride.status !== 'completed') {
      res.status(400).json({ error: 'Reviews are only allowed after the ride is completed.' });
      return;
    }

    if (booking.rating_submitted !== undefined) {
      res.status(409).json({ error: 'You have already submitted a review for this ride.' });
      return;
    }

    const numericStars = Math.trunc(Number(stars));
    if (!Number.isFinite(numericStars) || numericStars < 1 || numericStars > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
      return;
    }

    bookingsStore[bIdx] = {
      ...booking,
      rating_submitted: numericStars,
      rating_comment: typeof comment === 'string' ? comment.trim().slice(0, 300) : undefined,
    };

    const dIdx = usersStore.findIndex((u) => u.id === ride.driver_id);
    if (dIdx >= 0) {
      const u = usersStore[dIdx];
      const nextTotal = u.total_ratings + 1;
      const nextAvg = (u.rating * u.total_ratings + numericStars) / nextTotal;
      usersStore[dIdx] = {
        ...u,
        rating: Number(nextAvg.toFixed(2)),
        total_ratings: nextTotal,
      };
    }

    res.json({
      booking: bookingsStore[bIdx],
      driver: dIdx >= 0 ? toPublicDriverProfile(usersStore[dIdx]) : null,
    });
  });

  app.get('/api/notifications', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    res.json({
      notifications: notificationsStore.filter((n) => n.user_id === user.id),
    });
  });

  app.post('/api/notifications/read', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const { id } = req.body as { id?: string };
    for (let i = 0; i < notificationsStore.length; i += 1) {
      if (notificationsStore[i].user_id === user.id && (!id || notificationsStore[i].id === id)) {
        notificationsStore[i] = { ...notificationsStore[i], is_read: true };
      }
    }
    res.json({ success: true });
  });

  app.patch('/api/profile', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }

    const body = req.body as {
      full_name?: string;
      org_badge?: string;
      avatar_url?: string;
      car_model?: string;
      car_color?: string;
      plate_number?: string;
      emergency_contact_name?: string;
      emergency_contact_phone?: string;
    };

    if (typeof body.full_name === 'string' && body.full_name.trim().length >= 3) {
      user.full_name = body.full_name.trim().slice(0, 80);
    }
    if (typeof body.org_badge === 'string') {
      user.org_badge = body.org_badge.trim().slice(0, 40) || undefined;
    }
    if (typeof body.avatar_url === 'string' && body.avatar_url.startsWith('data:image/')) {
      user.avatar_url = body.avatar_url;
    }
    if (typeof body.emergency_contact_name === 'string') {
      user.emergency_contact_name = body.emergency_contact_name.trim().slice(0, 80) || undefined;
    }
    if (typeof body.emergency_contact_phone === 'string') {
      user.emergency_contact_phone = body.emergency_contact_phone.trim().slice(0, 24) || undefined;
    }
    if (user.role === 'driver_and_passenger') {
      if (typeof body.car_model === 'string' && body.car_model.trim()) {
        user.car_model = body.car_model.trim().slice(0, 60);
      }
      if (typeof body.car_color === 'string' && body.car_color.trim()) {
        user.car_color = body.car_color.trim().slice(0, 30);
      }
      if (typeof body.plate_number === 'string' && body.plate_number.trim()) {
        user.plate_number = body.plate_number.trim().toUpperCase().slice(0, 16);
      }
    }

    res.json({
      user: toClientUserProfile(user),
      publicDriver: toPublicDriverProfile(user),
    });
  });

  // Submit driver verification request (ALL 4 KYC files + vehicle info mandatory)
  app.post('/api/profile/driver-application', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    if (user.role === 'admin') {
      res.status(400).json({ error: 'Admin accounts cannot apply as drivers.' });
      return;
    }

    const { car_model, car_color, plate_number } = req.body as {
      car_model?: string;
      car_color?: string;
      plate_number?: string;
    };

    if (!car_model?.trim() || !car_color?.trim() || !plate_number?.trim()) {
      res.status(400).json({
        error: 'Car Model, Car Color, and Number Plate are required for driver verification.',
      });
      return;
    }
    if (
      !user.cnic_doc_id ||
      !user.license_doc_id ||
      !user.vehicle_card_doc_id ||
      !user.face_selfie_doc_id
    ) {
      res.status(400).json({
        error:
          'All 4 security documents are mandatory: CNIC, Driving License, Vehicle Registration Card, and Live Face Verification Selfie.',
      });
      return;
    }

    user.car_model = car_model.trim().slice(0, 60);
    user.car_color = car_color.trim().slice(0, 30);
    user.plate_number = plate_number.trim().toUpperCase().slice(0, 16);
    user.driver_verification_status = 'pending';
    if (user.role !== 'driver_and_passenger') {
      user.role = 'passenger';
      user.is_verified = false;
    }

    res.json({ user: toClientUserProfile(user) });
  });

  app.post('/api/complaints', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to submit a complaint.' });
      return;
    }

    const body = req.body as {
      ride_id?: string;
      driver_name?: string;
      driver_plate?: string;
      route_summary?: string;
      category?: ComplaintCategory;
      description?: string;
    };

    if (!body?.description || body.description.trim().length < 10) {
      res.status(400).json({
        error: 'Complaint description must be at least 10 characters.',
      });
      return;
    }

    const safeCategory: ComplaintCategory = ALLOWED_COMPLAINT_CATEGORIES.includes(
      body.category as ComplaintCategory
    )
      ? (body.category as ComplaintCategory)
      : 'other';

    const complaint: StoredComplaint = {
      id: `cmp-${crypto.randomUUID()}`,
      ticket_code: `RM-CMP-${crypto.randomInt(1000, 10000)}`,
      reporter_id: user.id,
      reporter_name: user.full_name,
      reporter_phone: user.phone_whatsapp,
      ride_id: typeof body.ride_id === 'string' ? body.ride_id.slice(0, 64) : undefined,
      driver_name: typeof body.driver_name === 'string' ? body.driver_name.trim().slice(0, 80) : undefined,
      driver_plate: typeof body.driver_plate === 'string' ? body.driver_plate.trim().toUpperCase().slice(0, 20) : undefined,
      route_summary: typeof body.route_summary === 'string' ? body.route_summary.trim().slice(0, 120) : undefined,
      category: safeCategory,
      description: body.description.trim().slice(0, 1500),
      status: 'received',
      created_at: new Date().toISOString(),
    };

    const existing = readComplaints();
    saveComplaints([complaint, ...existing]);
    console.info(`[RouteMate Complaint] ${complaint.ticket_code} (${complaint.category})`);

    const notif: AppNotification = {
      id: `notif-${crypto.randomUUID()}`,
      user_id: user.id,
      ride_id: complaint.ride_id,
      type: 'complaint_received',
      title: `Complaint Logged · ${complaint.ticket_code}`,
      message: 'Your complaint has been sent directly to the RouteMate Trust & Safety team.',
      is_read: false,
      created_at: 'Just now',
    };
    notificationsStore.unshift(notif);

    res.status(201).json({ success: true, complaint, notification: notif });
  });

  app.get('/api/complaints/my', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const mine = readComplaints().filter((c) => c.reporter_id === user.id);
    res.json({ complaints: mine });
  });

  // --------------------------------------------------------------------------
  // ADMIN PANEL APIs — Server-side role === 'admin' check on every endpoint
  // --------------------------------------------------------------------------
  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }
    next();
  };

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const driverApplicants = usersStore
      .filter(
        (u) =>
          u.role !== 'admin' &&
          (u.driver_verification_status === 'pending' ||
            u.driver_verification_status === 'approved' ||
            u.driver_verification_status === 'rejected')
      )
      .map(toClientUserProfile);

    res.json({
      complaints: readComplaints(),
      driverApplicants,
    });
  });

  app.post('/api/admin/drivers/:id/verify', requireAdmin, (req, res) => {
    const target = usersStore.find((u) => u.id === req.params.id);
    if (!target || target.role === 'admin') {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }

    const { decision } = req.body as { decision?: 'approved' | 'rejected' };
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }

    if (decision === 'approved') {
      const hasAllFourDocs =
        Boolean(target.cnic_doc_id || target.cnic_verified) &&
        Boolean(target.license_doc_id || target.license_verified) &&
        Boolean(target.vehicle_card_doc_id || target.vehicle_card_verified) &&
        Boolean(target.face_selfie_doc_id || target.face_verified);
      if (!hasAllFourDocs) {
        res.status(400).json({
          error:
            'Applicant is missing one of the 4 required KYC files (CNIC, License, Vehicle Card, Face Selfie).',
        });
        return;
      }
      target.driver_verification_status = 'approved';
      target.role = 'driver_and_passenger';
      target.is_verified = true;
      target.cnic_verified = true;
      target.license_verified = true;
      target.vehicle_card_verified = true;
      target.face_verified = true;
    } else {
      target.driver_verification_status = 'rejected';
      target.role = 'passenger';
      target.is_verified = false;
      target.cnic_verified = false;
      target.license_verified = false;
      target.vehicle_card_verified = false;
      target.face_verified = false;
    }

    notificationsStore.unshift({
      id: `notif-${crypto.randomUUID()}`,
      user_id: target.id,
      type: 'verification_update',
      title:
        decision === 'approved'
          ? 'Driver Verification Approved'
          : 'Driver Verification Update',
      message:
        decision === 'approved'
          ? 'Your CNIC, License, Vehicle Card, and Face Verification are approved. You can now offer rides on RouteMate.'
          : 'Your driver verification request needs updated documents or a clearer face photo. Please check your Profile.',
      is_read: false,
      created_at: 'Just now',
    });

    res.json({ user: toClientUserProfile(target) });
  });

  app.patch('/api/admin/complaints/:id', requireAdmin, (req, res) => {
    const { status } = req.body as { status?: StoredComplaint['status'] };
    if (status !== 'received' && status !== 'under_review' && status !== 'resolved') {
      res.status(400).json({ error: 'Invalid complaint status.' });
      return;
    }
    const list = readComplaints();
    const idx = list.findIndex((c) => c.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    list[idx] = { ...list[idx], status };
    saveComplaints(list);
    res.json({ complaint: list[idx] });
  });

  // --------------------------------------------------------------------------
  // OPTION 5: LIVE TRIP STAGES, RIDE-START OTP PIN & LIVE GPS LOCATION
  // --------------------------------------------------------------------------
  const STAGE_ORDER: TripStage[] = [
    'scheduled',
    'driver_on_way',
    'driver_arrived',
    'in_progress',
    'completed',
  ];

  const STAGE_LABELS: Record<TripStage, string> = {
    scheduled: 'Scheduled',
    driver_on_way: 'Driver on the Way',
    driver_arrived: 'Driver Arrived at Pickup',
    in_progress: 'Trip In Progress',
    completed: 'Completed',
  };

  app.post('/api/rides/:id/stage', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const idx = ridesStore.findIndex((r) => r.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Ride not found.' });
      return;
    }
    const ride = ridesStore[idx];
    if (ride.driver_id !== user.id) {
      res.status(403).json({ error: 'Only the assigned ride driver can update trip status.' });
      return;
    }

    const { stage, bookingPin } = req.body as { stage?: TripStage; bookingPin?: string };
    if (!stage || !STAGE_ORDER.includes(stage)) {
      res.status(400).json({ error: 'Invalid trip stage.' });
      return;
    }

    const currentStage = ride.trip_stage ?? (ride.status === 'completed' ? 'completed' : 'scheduled');
    const curIdx = STAGE_ORDER.indexOf(currentStage);
    const nextIdx = STAGE_ORDER.indexOf(stage);
    if (nextIdx <= curIdx) {
      res.status(409).json({
        error: `Trip cannot move backward from "${STAGE_LABELS[currentStage]}" to "${STAGE_LABELS[stage]}".`,
      });
      return;
    }

    // When starting trip (in_progress), if passenger bookings exist and aren't PIN-verified yet, check optional PIN
    const rideConfirmedBookings = bookingsStore.filter(
      (b) => b.ride_id === ride.id && b.status === 'confirmed'
    );
    if (stage === 'in_progress' && typeof bookingPin === 'string' && bookingPin.trim()) {
      const cleanPin = bookingPin.trim();
      const matched = rideConfirmedBookings.find((b) => b.ride_pin === cleanPin);
      if (!matched) {
        res.status(401).json({ error: 'Invalid 4-digit Passenger Ride PIN. Please check with your passenger.' });
        return;
      }
      const bIdx = bookingsStore.findIndex((b) => b.id === matched.id);
      if (bIdx >= 0) {
        bookingsStore[bIdx] = {
          ...bookingsStore[bIdx],
          pin_verified_at: new Date().toISOString(),
        };
      }
    }

    const nowIso = new Date().toISOString();
    ridesStore[idx] = {
      ...ride,
      trip_stage: stage,
      stage_updated_at: nowIso,
      status: stage === 'completed' ? 'completed' : ride.status,
    };

    for (const b of rideConfirmedBookings) {
      notificationsStore.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: b.passenger_id,
        ride_id: ride.id,
        booking_id: b.id,
        type: 'trip_stage',
        title: `${STAGE_LABELS[stage]} · ${ride.start_location} → ${ride.destination}`,
        message: `${user.full_name} updated your trip status to "${STAGE_LABELS[stage]}".`,
        is_read: false,
        created_at: 'Just now',
      });
    }

    broadcastRealtimeEvent({
      type: 'trip:stage',
      ride: ridesStore[idx],
    });

    res.json({ ride: ridesStore[idx] });
  });

  app.post('/api/bookings/:id/verify-pin', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const bIdx = bookingsStore.findIndex((b) => b.id === req.params.id);
    if (bIdx < 0) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const booking = bookingsStore[bIdx];
    const ride = ridesStore.find((r) => r.id === booking.ride_id);
    if (!ride || ride.driver_id !== user.id) {
      res.status(403).json({ error: 'Only the ride driver can verify a passenger pickup PIN.' });
      return;
    }
    if (booking.status !== 'confirmed') {
      res.status(400).json({ error: 'Booking is not confirmed.' });
      return;
    }

    const { pin } = req.body as { pin?: string };
    const cleanPin = (pin ?? '').replace(/\D/g, '');
    if (!booking.ride_pin || cleanPin !== booking.ride_pin) {
      res.status(401).json({ error: 'Incorrect 4-digit Ride PIN.' });
      return;
    }

    const nowIso = new Date().toISOString();
    bookingsStore[bIdx] = {
      ...booking,
      pin_verified_at: nowIso,
    };

    notificationsStore.unshift({
      id: `notif-${crypto.randomUUID()}`,
      user_id: booking.passenger_id,
      ride_id: ride.id,
      booking_id: booking.id,
      type: 'trip_stage',
      title: 'Pickup PIN Verified',
      message: `${user.full_name} verified your 4-digit pickup PIN. Have a safe journey!`,
      is_read: false,
      created_at: 'Just now',
    });

    const { ride_pin: _omitPin, live_share_token: _omitToken, ...safeDriverBooking } =
      bookingsStore[bIdx];
    res.json({ verified: true, booking: safeDriverBooking });
  });

  app.post('/api/rides/:id/location', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const idx = ridesStore.findIndex((r) => r.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Ride not found.' });
      return;
    }
    const ride = ridesStore[idx];
    if (ride.driver_id !== user.id) {
      res.status(403).json({ error: 'Only the ride driver can update live GPS location.' });
      return;
    }
    const { lat, lng, heading } = req.body as { lat?: number; lng?: number; heading?: number };
    if (!isValidGeoPoint({ lat, lng })) {
      res.status(400).json({ error: 'Valid GPS coordinates (lat, lng) are required.' });
      return;
    }
    const location = {
      lat: lat!,
      lng: lng!,
      heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : undefined,
      updated_at: new Date().toISOString(),
    };
    ridesStore[idx] = { ...ride, live_driver_location: location };
    broadcastRealtimeEvent({
      type: 'ride:location',
      rideId: ride.id,
      location,
    });
    res.json({ location });
  });

  app.get('/api/rides/:id/tracking', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ride = ridesStore.find((r) => r.id === req.params.id);
    if (!ride) {
      res.status(404).json({ error: 'Ride not found.' });
      return;
    }
    const isConfirmedPassenger = bookingsStore.some(
      (b) => b.ride_id === ride.id && b.passenger_id === user.id && b.status === 'confirmed'
    );
    if (ride.driver_id !== user.id && !isConfirmedPassenger && user.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Confirmed trip participants only.' });
      return;
    }
    res.json({
      ride_id: ride.id,
      trip_stage: ride.trip_stage ?? (ride.status === 'completed' ? 'completed' : 'scheduled'),
      stage_updated_at: ride.stage_updated_at,
      live_driver_location: ride.live_driver_location,
      start_coords: ride.start_coords,
      dest_coords: ride.dest_coords,
    });
  });

  // --------------------------------------------------------------------------
  // OPTION 4: INDRIVE-STYLE LIVE SAFETY SHIELD, SOS & SHARE RIDE LINK
  // --------------------------------------------------------------------------
  app.post('/api/bookings/:id/sos', (req, res) => {
    const user = getRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const booking = bookingsStore.find((b) => b.id === req.params.id);
    if (!booking || booking.status !== 'confirmed') {
      res.status(404).json({ error: 'Active confirmed booking not found.' });
      return;
    }
    const ride = ridesStore.find((r) => r.id === booking.ride_id);
    if (!ride) {
      res.status(404).json({ error: 'Ride not found.' });
      return;
    }
    if (booking.passenger_id !== user.id && ride.driver_id !== user.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const { lat, lng, note } = req.body as { lat?: number; lng?: number; note?: string };
    const driver = usersStore.find((u) => u.id === ride.driver_id);
    const alert = {
      id: `sos-${crypto.randomUUID()}`,
      booking_id: booking.id,
      ride_id: ride.id,
      triggered_by_user_id: user.id,
      triggered_by_name: user.full_name,
      route_summary: `${ride.start_location} → ${ride.destination} (Pickup: ${booking.pickup_stop})`,
      lat: typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined,
      lng: typeof lng === 'number' && Number.isFinite(lng) ? lng : undefined,
      note: typeof note === 'string' ? note.trim().slice(0, 300) || undefined : undefined,
      created_at: new Date().toISOString(),
    };
    safetyAlertsStore.unshift(alert);

    const adminUser = usersStore.find((u) => u.role === 'admin');
    if (adminUser) {
      notificationsStore.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: adminUser.id,
        ride_id: ride.id,
        booking_id: booking.id,
        type: 'sos_alert',
        title: `URGENT SOS · ${user.full_name}`,
        message: `Safety SOS triggered on ${ride.start_location} → ${ride.destination} (${driver?.car_model ?? 'Car'} · ${driver?.plate_number ?? 'Plate N/A'}).`,
        is_read: false,
        created_at: 'Just now',
      });
    }

    res.status(201).json({
      alert,
      liveShareToken: booking.live_share_token,
      emergencyContact:
        user.emergency_contact_phone && user.emergency_contact_name
          ? {
              name: user.emergency_contact_name,
              phone: user.emergency_contact_phone,
            }
          : null,
    });
  });

  // Public unguessable-token live tracking view for trusted family/friends (zero PII leak)
  app.get('/api/safety/track/:shareToken', (req, res) => {
    const rawToken = req.params.shareToken?.trim() ?? '';
    if (!/^[a-f0-9]{24,64}$/i.test(rawToken)) {
      res.status(404).json({ error: 'Invalid or expired trip share link.' });
      return;
    }
    const booking = bookingsStore.find((b) => b.live_share_token === rawToken);
    if (!booking) {
      res.status(404).json({ error: 'Trip share link not found or expired.' });
      return;
    }
    const ride = ridesStore.find((r) => r.id === booking.ride_id);
    if (!ride) {
      res.status(404).json({ error: 'Associated ride not found.' });
      return;
    }
    const driver = usersStore.find((u) => u.id === ride.driver_id);
    const stage = ride.trip_stage ?? (ride.status === 'completed' ? 'completed' : 'scheduled');
    const isActive = booking.status === 'confirmed' && stage !== 'completed' && ride.status !== 'completed';

    const payload: SafetyTrackPayload = {
      token: rawToken,
      active: isActive,
      route_from: ride.start_location,
      route_to: ride.destination,
      pickup_stop: booking.pickup_stop,
      departure_time: ride.departure_time,
      trip_stage: stage,
      driver_first_name: driver ? driver.full_name.split(' ')[0] : 'Driver',
      driver_rating: driver?.rating ?? 5.0,
      car_model: driver?.car_model,
      car_color: driver?.car_color,
      plate_number: driver?.plate_number,
      start_coords: ride.start_coords,
      dest_coords: ride.dest_coords,
      pickup_coords: booking.pickup_coords,
      live_driver_location: ride.live_driver_location,
      updated_at: ride.live_driver_location?.updated_at ?? ride.stage_updated_at,
    };

    res.json({ tracking: payload });
  });

  // Reject any unknown /api/* route with JSON 404 rather than SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const status = typeof err.status === 'number' && err.status >= 400 ? err.status : 500;
      if (process.env.NODE_ENV === 'production') {
        res.status(status).json({ error: status === 500 ? 'Internal server error.' : err.message });
      } else {
        res.status(status).json({ error: err.message || 'Server error.' });
      }
    }
  );

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RouteMate server + WebSocket running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
