import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import { generateTotpSecret, totpCode } from '../server/security/totp';
import { runRetention } from '../server/services/retention';
import { ADMIN_PASSWORD, cookieFrom, DEMO_PASSWORD, jpegWithExif, startTestServer, type TestServer } from './helpers';

const ZAINAB = { phone: '3125489210', id: 'user-passenger-1' };
const DAY = 24 * 60 * 60 * 1000;

let t: TestServer;
before(async () => {
  t = await startTestServer();
});
after(async () => {
  await t.close();
});

async function login(phoneDigits: string, password = DEMO_PASSWORD, headers: Record<string, string> = {}) {
  return t.api('POST', '/api/auth/login', { body: { phoneDigits, password }, headers });
}

describe('response format & transport security', () => {
  it('wraps responses in the agreed envelope', async () => {
    const ok = await t.api('GET', '/api/health');
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { ok: true, data: { status: 'ok' } });
    const err = await t.api('GET', '/api/does-not-exist');
    assert.equal(err.status, 404);
    assert.equal(err.body.ok, false);
    assert.equal(err.body.code, 'NOT_FOUND');
    assert.equal(typeof err.body.error, 'string');
    assert.equal(typeof err.body.requestId, 'string');
  });

  it('sends strict security headers on API responses', async () => {
    const res = await t.api('GET', '/api/health');
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('rejects state-changing requests from foreign origins (CSRF)', async () => {
    const res = await login(ZAINAB.phone, DEMO_PASSWORD, { Origin: 'https://evil.example' });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'CSRF_ORIGIN_REJECTED');
  });

  it('validates input and explains the problem', async () => {
    const res = await t.api('POST', '/api/auth/register', {
      body: { full_name: 'Ali Khan', phoneDigits: '3111111111', password: 'Good#Passw0rd' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'VALIDATION_ERROR');
    assert.match(res.body.error, /Terms/);
  });
});

describe('registration, login and sessions', () => {
  it('registers with a strong password only, and blocks duplicate numbers', async () => {
    const base = { full_name: 'Ali Khan', phoneDigits: '3111111111', accepted_terms: true };
    const weak = await t.api('POST', '/api/auth/register', { body: { ...base, password: 'weakpass' } });
    assert.equal(weak.body.code, 'WEAK_PASSWORD');

    const created = await t.api('POST', '/api/auth/register', { body: { ...base, password: 'Good#Passw0rd' } });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.user.phone_whatsapp, '+92 311 1111111');
    assert.equal(created.body.data.user.password_hash, undefined);
    assert.ok(created.body.data.sessionToken);
    const setCookie = created.headers.getSetCookie().join('\n');
    assert.match(setCookie, /rm_refresh=rt_/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Path=\/api\/auth/);

    const dup = await t.api('POST', '/api/auth/register', { body: { ...base, password: 'Good#Passw0rd' } });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.code, 'PHONE_TAKEN');
  });

  it('rejects wrong passwords without revealing whether the number exists', async () => {
    const wrong = await login(ZAINAB.phone, 'Wrong#Pass1');
    const unknown = await login('3999999999', 'Wrong#Pass1');
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error);
  });

  it('issues a short-lived access token and restores the session from the refresh cookie', async () => {
    const res = await login(ZAINAB.phone);
    assert.equal(res.status, 200);
    const token = res.body.data.sessionToken;
    const me = await t.api('GET', '/api/auth/me', { token });
    assert.equal(me.body.data.user.id, ZAINAB.id);

    // Page reload: no access token in memory, only the HttpOnly cookie.
    const cookie = cookieFrom(res.headers, 'rm_refresh')!;
    const restored = await t.api('GET', '/api/auth/me', { cookie });
    assert.equal(restored.status, 200);
    assert.ok(restored.body.data.sessionToken);
    const rotated = cookieFrom(restored.headers, 'rm_refresh');
    assert.ok(rotated);
    assert.notEqual(rotated, cookie, 'refresh token must rotate on every use');
  });

  it('detects a stolen refresh token being replayed and kills the session', async () => {
    const res = await login(ZAINAB.phone);
    const firstCookie = cookieFrom(res.headers, 'rm_refresh')!;
    const rotated = await t.api('POST', '/api/auth/refresh', { cookie: firstCookie });
    assert.equal(rotated.status, 200);
    const newToken = rotated.body.data.sessionToken;
    assert.equal((await t.api('GET', '/api/auth/me', { token: newToken })).status, 200);

    // Age the first token's use beyond the race window, then replay it.
    await t.ctx.db.query(`UPDATE refresh_tokens SET used_at = NOW() - INTERVAL '5 minutes' WHERE used_at IS NOT NULL`);
    const replay = await t.api('POST', '/api/auth/refresh', { cookie: firstCookie });
    assert.equal(replay.status, 401);
    assert.equal(replay.body.code, 'SESSION_REVOKED');
    const after = await t.api('GET', '/api/auth/me', { token: newToken });
    assert.equal(after.status, 401);
  });

  it('requires X-Requested-With for cookie-based refresh', async () => {
    const res = await login(ZAINAB.phone);
    const cookie = cookieFrom(res.headers, 'rm_refresh')!;
    const raw = await fetch(`${t.base}/api/auth/refresh`, { method: 'POST', headers: { Cookie: cookie } });
    assert.equal(raw.status, 403);
  });

  it('gives native apps the refresh token in the body instead of a cookie', async () => {
    const res = await login(ZAINAB.phone, DEMO_PASSWORD, { 'X-Client-Platform': 'mobile' });
    assert.match(res.body.data.refreshToken, /^rt_/);
    assert.equal(cookieFrom(res.headers, 'rm_refresh'), null);
    const refreshed = await t.api('POST', '/api/auth/refresh', { body: { refreshToken: res.body.data.refreshToken } });
    assert.equal(refreshed.status, 200);
    assert.match(refreshed.body.data.refreshToken, /^rt_/);
  });

  it('logout revokes the session immediately', async () => {
    const res = await login(ZAINAB.phone);
    const token = res.body.data.sessionToken;
    assert.equal((await t.api('POST', '/api/auth/logout', { token })).status, 200);
    const me = await t.api('GET', '/api/auth/me', { token });
    assert.equal(me.status, 401);
  });

  it('tells the client when an access token has expired so it can refresh', async () => {
    const now = Math.floor(Date.now() / 1000);
    const session = (await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0];
    const fresh = await t.tokenFor(session);
    const sid = JSON.parse(Buffer.from(fresh.split('.')[1], 'base64url').toString()).sid;
    const expired = t.ctx.signer.sign({ typ: 'access', sub: ZAINAB.id, sid, iat: now - 1000, exp: now - 10 });
    const res = await t.api('GET', '/api/my-rides', { token: expired });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'TOKEN_EXPIRED');
  });

  it('password reset by SMS code signs out every device', async () => {
    const user = await t.createUser('3222222222');
    const token = await t.tokenFor(user);
    const forgot = await t.api('POST', '/api/auth/password/forgot', { body: { phoneDigits: '3222222222' } });
    assert.equal(forgot.status, 200);
    const unknown = await t.api('POST', '/api/auth/password/forgot', { body: { phoneDigits: '3222222299' } });
    assert.deepEqual(unknown.body, forgot.body);

    // Plant a known code (the real one went to the dev SMS console).
    const { hashOtp } = await import('../server/routes/auth');
    await t.ctx.db.query('UPDATE otp_challenges SET code_hash = $1 WHERE phone_e164 = $2', [
      hashOtp(t.ctx, 'reset_password', '+923222222222', '123456'),
      '+923222222222',
    ]);
    const bad = await t.api('POST', '/api/auth/password/reset', {
      body: { phoneDigits: '3222222222', code: '654321', newPassword: 'New#Passw0rd' },
    });
    assert.equal(bad.body.code, 'OTP_INVALID');
    const good = await t.api('POST', '/api/auth/password/reset', {
      body: { phoneDigits: '3222222222', code: '123456', newPassword: 'New#Passw0rd' },
    });
    assert.equal(good.status, 200);
    assert.equal((await t.api('GET', '/api/auth/me', { token })).status, 401);
    assert.equal((await login('3222222222', 'New#Passw0rd')).status, 200);
  });
});

describe('admin two-factor authentication', () => {
  it('requires a TOTP code, rejects replays, and blocks admin APIs without it', async () => {
    const secret = generateTotpSecret();
    const admin = (await t.ctx.repo.listUsersByIds(['admin-1']))[0];
    await t.ctx.repo.updateUser(admin.id, {
      mfa_enabled: true,
      mfa_secret_enc: t.ctx.encryptor.encryptString(secret, `totp:${admin.id}`),
    });
    t.ctx.config.adminMfaRequired = true;
    try {
      const step1 = await login('3000000001', ADMIN_PASSWORD);
      assert.equal(step1.status, 200);
      assert.equal(step1.body.data.mfaRequired, true);
      assert.equal(step1.body.data.sessionToken, undefined);

      const mfaToken = step1.body.data.mfaToken;
      const wrong = await t.api('POST', '/api/auth/mfa/verify', { body: { mfaToken, code: '000000' } });
      assert.equal(wrong.status, 401);

      const code = totpCode(secret, Math.floor(Date.now() / 30000));
      const ok = await t.api('POST', '/api/auth/mfa/verify', { body: { mfaToken, code } });
      assert.equal(ok.status, 200);
      const adminToken = ok.body.data.sessionToken;
      assert.equal((await t.api('GET', '/api/admin/overview', { token: adminToken })).status, 200);

      const replay = await t.api('POST', '/api/auth/mfa/verify', { body: { mfaToken, code } });
      assert.equal(replay.status, 401);

      const noMfaSession = await t.tokenFor(admin, { mfaVerified: false });
      const blocked = await t.api('GET', '/api/admin/overview', { token: noMfaSession });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.code, 'MFA_REQUIRED');

      const passengerToken = await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]);
      assert.equal((await t.api('GET', '/api/admin/overview', { token: passengerToken })).status, 403);
    } finally {
      t.ctx.config.adminMfaRequired = false;
    }
  });
});

describe('private KYC documents', () => {
  it('encrypts files at rest, strips EXIF, and only lets the owner or an admin read them', async () => {
    const owner = await t.createUser('3333333333');
    const ownerToken = await t.tokenFor(owner);
    const original = jpegWithExif();
    const up = await t.api('POST', '/api/documents/upload', {
      token: ownerToken,
      body: { docKind: 'cnic', fileName: 'my cnic.jpg', dataBase64: `data:image/jpeg;base64,${original.toString('base64')}` },
    });
    assert.equal(up.status, 201);
    const docId = up.body.data.docId;

    const stored = [...t.storage.blobs.values()].at(-1)!;
    assert.equal(stored.subarray(0, 4).toString(), 'RME1');
    assert.equal(stored.includes(Buffer.from('GPS-SECRET-LOCATION')), false);
    assert.equal(stored.includes(original.subarray(-15)), false);

    const mine = await t.api('GET', `/api/documents/${docId}`, { token: ownerToken });
    assert.equal(mine.status, 200);
    assert.equal(mine.headers.get('content-type'), 'image/jpeg');
    assert.equal((mine.body as Buffer).includes(Buffer.from('GPS-SECRET-LOCATION')), false);

    const stranger = await t.tokenFor(await t.createUser('3333333334'));
    assert.equal((await t.api('GET', `/api/documents/${docId}`, { token: stranger })).status, 403);

    const adminToken = await t.tokenFor((await t.ctx.repo.listUsersByIds(['admin-1']))[0], { mfaVerified: true });
    assert.equal((await t.api('GET', `/api/documents/${docId}`, { token: adminToken })).status, 200);
    const audit = await t.ctx.repo.listAudit();
    assert.ok(audit.some((a) => a.action === 'admin.document_viewed' && a.target_id === docId));
  });

  it('rejects files that are not images or PDFs, whatever their name', async () => {
    const token = await t.tokenFor(await t.createUser('3333333335'));
    const res = await t.api('POST', '/api/documents/upload', {
      token,
      body: { docKind: 'license', fileName: 'licence.jpg', dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64') },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'UNSUPPORTED_FILE');
  });
});

describe('rides & privacy', () => {
  it('never exposes phones or live GPS on the public ride board', async () => {
    const res = await t.api('GET', '/api/rides');
    assert.equal(res.status, 200);
    const text = JSON.stringify(res.body);
    assert.equal(text.includes('phone_whatsapp'), false);
    assert.equal(text.includes('+92'), false);
    assert.ok(res.body.data.rides.every((r: any) => r.live_driver_location === undefined));
  });

  it('shows live GPS only to people on that trip', async () => {
    const token = await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]);
    const res = await t.api('GET', '/api/rides', { token });
    const ride6 = res.body.data.rides.find((r: any) => r.id === 'ride-6');
    assert.ok(ride6.live_driver_location);
    const stranger = await t.tokenFor(await t.createUser('3444444441'));
    assert.equal((await t.api('GET', '/api/rides/ride-6/tracking', { token: stranger })).status, 403);
  });

  it('only verified drivers can post rides, and only the driver can send GPS', async () => {
    const passengerToken = await t.tokenFor(await t.createUser('3444444442'));
    const post = await t.api('POST', '/api/rides', {
      token: passengerToken,
      body: { start_location: 'A', destination: 'B', total_seats: 2, fare_per_seat: 300 },
    });
    assert.equal(post.status, 403);
    const gps = await t.api('POST', '/api/rides/ride-6/location', { token: passengerToken, body: { lat: 33.6, lng: 73.1 } });
    assert.equal(gps.status, 403);
    const driverToken = await t.tokenFor((await t.ctx.repo.listUsersByIds(['driver-4']))[0]);
    const notStarted = await t.api('POST', '/api/rides/ride-3/location', { token: driverToken, body: { lat: 33.6, lng: 73.1 } });
    assert.equal(notStarted.status, 409);
  });
});

describe('bookings', () => {
  it('books a seat atomically and reveals phones only to the two parties', async () => {
    const passenger = await t.createUser('3555555551');
    const token = await t.tokenFor(passenger);
    const res = await t.api('POST', '/api/bookings', { token, body: { rideId: 'ride-1', seatsBooked: 1, paymentMethod: 'cash' } });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.ride.available_seats, 1);
    assert.match(res.body.data.booking.ride_pin, /^\d{4}$/);
    assert.equal(res.body.data.booking.driver_phone, '+92 300 9514208');

    const again = await t.api('POST', '/api/bookings', { token, body: { rideId: 'ride-1', seatsBooked: 1 } });
    assert.equal(again.body.code, 'DUPLICATE_BOOKING');

    const driverToken = await t.tokenFor((await t.ctx.repo.listUsersByIds(['driver-1']))[0]);
    const hub = await t.api('GET', '/api/my-rides', { token: driverToken });
    const seen = hub.body.data.driverBookings.find((b: any) => b.id === res.body.data.booking.id);
    assert.equal(seen.passenger_phone, '+92 355 5555551');
    assert.equal(seen.ride_pin, undefined, 'driver must ask the passenger for the PIN');
    assert.equal(seen.live_share_token, undefined);

    const own = await t.api('POST', '/api/bookings', { token: driverToken, body: { rideId: 'ride-1', seatsBooked: 1 } });
    assert.equal(own.body.code, 'OWN_RIDE');
  });

  it('never oversells seats under concurrent bookings', async () => {
    const ride = await t.ctx.repo.createRide({
      id: 'ride-race', driver_id: 'driver-3', ride_type: 'intra_city', start_location: 'X', destination: 'Y',
      waypoints: [], ride_date: new Date().toISOString().slice(0, 10), departure_time: '09:00 AM', is_recurring: false,
      total_seats: 1, available_seats: 1, fare_per_seat: 200, status: 'active', trip_stage: 'scheduled',
    });
    const tokens = await Promise.all(
      [1, 2, 3, 4, 5].map(async (i) => t.tokenFor(await t.createUser(`36666666${i}0`)))
    );
    const results = await Promise.all(
      tokens.map((token) => t.api('POST', '/api/bookings', { token, body: { rideId: ride.id, seatsBooked: 1 } }))
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.body.code === 'CAR_FULL').length, 4);
    const final = await t.ctx.repo.getRide(ride.id);
    assert.equal(final!.available_seats, 0);
    assert.equal(final!.status, 'full');
  });

  it('pays from the wallet and refunds on cancellation', async () => {
    const token = await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]);
    const before = (await t.ctx.repo.getUserById('driver-5'))!.wallet_balance_pkr;
    const booked = await t.api('POST', '/api/bookings', { token, body: { rideId: 'ride-5', seatsBooked: 1, paymentMethod: 'wallet' } });
    assert.equal(booked.status, 201);
    assert.equal(booked.body.data.wallet_balance_pkr, 2500 - 1900);
    assert.equal((await t.ctx.repo.getUserById('driver-5'))!.wallet_balance_pkr, before + 1900);

    const cancelled = await t.api('POST', `/api/bookings/${booked.body.data.booking.id}/cancel`, { token });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.wallet_balance_pkr, 2500);
    assert.equal(cancelled.body.data.booking.payment_status, 'refunded');
    assert.equal((await t.ctx.repo.getUserById('driver-5'))!.wallet_balance_pkr, before);

    const tooMuch = await t.api('POST', '/api/bookings', { token, body: { rideId: 'ride-5', seatsBooked: 2, paymentMethod: 'wallet' } });
    assert.equal(tooMuch.status, 402);
  });

  it('refuses payment methods that are switched off (pilot: cash only)', async () => {
    t.ctx.config.paymentMethods = ['cash'];
    try {
      const token = await t.tokenFor(await t.createUser('3555555552'));
      const res = await t.api('POST', '/api/bookings', { token, body: { rideId: 'ride-3', seatsBooked: 1, paymentMethod: 'wallet' } });
      assert.equal(res.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
    } finally {
      t.ctx.config.paymentMethods = ['cash', 'wallet', 'online'];
    }
  });

  it('limits chat and phone numbers to the passenger and driver', async () => {
    const zainab = await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]);
    const mine = await t.api('GET', '/api/bookings/booking-active-demo-1/messages', { token: zainab });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.data.counterpartPhone, '+92 300 9514208');
    const stranger = await t.tokenFor(await t.createUser('3555555553'));
    assert.equal((await t.api('GET', '/api/bookings/booking-active-demo-1/messages', { token: stranger })).status, 403);
  });

  it('locks the pickup PIN after 5 wrong guesses', async () => {
    const passenger = await t.createUser('3555555554');
    const booked = await t.api('POST', '/api/bookings', { token: await t.tokenFor(passenger), body: { rideId: 'ride-3', seatsBooked: 1 } });
    const bookingId = booked.body.data.booking.id;
    const pin: string = booked.body.data.booking.ride_pin;
    const wrong = pin === '0000' ? '1111' : '0000';
    const driverToken = await t.tokenFor((await t.ctx.repo.listUsersByIds(['driver-4']))[0]);
    for (let i = 0; i < 5; i += 1) {
      const r = await t.api('POST', `/api/bookings/${bookingId}/verify-pin`, { token: driverToken, body: { pin: wrong } });
      assert.equal(r.status, 401);
    }
    const locked = await t.api('POST', `/api/bookings/${bookingId}/verify-pin`, { token: driverToken, body: { pin } });
    assert.equal(locked.body.code, 'PIN_LOCKED');
  });

  it('only allows reviews after a completed ride, once', async () => {
    const zainab = await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]);
    const early = await t.api('POST', '/api/ratings', { token: zainab, body: { bookingId: 'booking-active-demo-1', stars: 5 } });
    assert.equal(early.body.code, 'RIDE_NOT_COMPLETED');
    const ok = await t.api('POST', '/api/ratings', { token: zainab, body: { bookingId: 'booking-past-1', stars: 4, comment: 'Smooth' } });
    assert.equal(ok.status, 200);
    const twice = await t.api('POST', '/api/ratings', { token: zainab, body: { bookingId: 'booking-past-1', stars: 1 } });
    assert.equal(twice.body.code, 'ALREADY_RATED');
  });
});

describe('real-time events', () => {
  function connect(token: string): Promise<{ ws: WebSocket; events: any[] }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${t.base.replace('http', 'ws')}/ws/chat`);
      const events: any[] = [];
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        events.push(msg);
        if (msg.type === 'chat:ready') resolve({ ws, events });
      });
      ws.on('open', () => ws.send(JSON.stringify({ type: 'chat:auth', token })));
      ws.on('error', reject);
    });
  }

  it('sends a ride’s live location only to its participants', async () => {
    const zainab = await connect(await t.tokenFor((await t.ctx.repo.listUsersByIds([ZAINAB.id]))[0]));
    const stranger = await connect(await t.tokenFor(await t.createUser('3777777771')));
    const driverToken = await t.tokenFor((await t.ctx.repo.listUsersByIds(['driver-1']))[0]);
    const res = await t.api('POST', '/api/rides/ride-6/location', { token: driverToken, body: { lat: 33.7, lng: 73.05 } });
    assert.equal(res.status, 200);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(zainab.events.some((e) => e.type === 'ride:location' && e.rideId === 'ride-6'));
    assert.equal(stranger.events.some((e) => e.type === 'ride:location'), false);
    zainab.ws.close();
    stranger.ws.close();
  });

  it('refuses chat rooms to non-participants', async () => {
    const stranger = await connect(await t.tokenFor(await t.createUser('3777777772')));
    stranger.ws.send(JSON.stringify({ type: 'chat:join', bookingId: 'booking-active-demo-1' }));
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(stranger.events.some((e) => e.type === 'chat:error'));
    assert.equal(stranger.events.some((e) => e.type === 'chat:history'), false);
    stranger.ws.close();
  });
});

describe('trip share link', () => {
  it('works during the trip and expires after it ends', async () => {
    const token = '7f4e91c2a3b8d0154c6e8f2a901b3d7e';
    const live = await t.api('GET', `/api/safety/track/${token}`);
    assert.equal(live.status, 200);
    assert.equal(live.body.data.tracking.active, true);
    assert.equal(JSON.stringify(live.body).includes('+92'), false);

    await t.ctx.repo.updateRide('ride-6', {
      status: 'completed',
      trip_stage: 'completed',
      completed_at: new Date(Date.now() - 2 * DAY).toISOString(),
    });
    assert.equal((await t.api('GET', `/api/safety/track/${token}`)).status, 404);
    assert.equal((await t.api('GET', '/api/safety/track/not-a-token')).status, 404);
  });
});

describe('account deletion & data retention', () => {
  it('deletes the account on request and purges personal data after 30 days', async () => {
    const user = await t.createUser('3888888881', { emergency_contact_phone: '+92 300 1112223' });
    const token = await t.tokenFor(user);
    await t.api('POST', '/api/documents/upload', {
      token,
      body: { docKind: 'face_selfie', dataBase64: jpegWithExif().toString('base64') },
    });
    const blobsBefore = t.storage.blobs.size;

    const wrong = await t.api('POST', '/api/account/delete', { token, body: { password: 'Nope#1234' } });
    assert.equal(wrong.status, 401);
    const del = await t.api('POST', '/api/account/delete', { token, body: { password: DEMO_PASSWORD } });
    assert.equal(del.status, 200);
    assert.equal((await t.api('GET', '/api/auth/me', { token })).status, 401);
    const relogin = await login('3888888881');
    assert.equal(relogin.body.code, 'ACCOUNT_DELETION_PENDING');

    await runRetention(t.ctx, new Date(Date.now() + 31 * DAY));
    const purged = await t.ctx.repo.getUserById(user.id);
    assert.equal(purged!.status, 'deleted');
    assert.equal(purged!.phone_e164, null);
    assert.equal(purged!.full_name, 'Deleted user');
    assert.equal(purged!.emergency_contact_phone, undefined);
    assert.equal(t.storage.blobs.size, blobsBefore - 1);
  });

  it('clears live GPS 24 hours after a trip unless an SOS was raised', async () => {
    await t.ctx.repo.updateRide('ride-1', {
      status: 'completed',
      trip_stage: 'completed',
      completed_at: new Date(Date.now() - 2 * DAY).toISOString(),
      live_driver_location: { lat: 33.6, lng: 73.0, updated_at: new Date().toISOString() },
    });
    await runRetention(t.ctx);
    assert.equal((await t.ctx.repo.getRide('ride-1'))!.live_driver_location, undefined);
  });

  it('deletes rejected applicants’ documents after 30 days', async () => {
    const applicant = await t.createUser('3888888882');
    const token = await t.tokenFor(applicant);
    await t.api('POST', '/api/documents/upload', { token, body: { docKind: 'cnic', dataBase64: jpegWithExif().toString('base64') } });
    await t.ctx.repo.updateUser(applicant.id, {
      driver_verification_status: 'rejected',
      driver_decided_at: new Date(Date.now() - 31 * DAY).toISOString(),
    });
    await runRetention(t.ctx);
    assert.equal((await t.ctx.repo.listDocumentsByOwner(applicant.id)).length, 0);
    assert.equal((await t.ctx.repo.getUserById(applicant.id))!.cnic_doc_id, undefined);
  });
});

describe('demo accounts', () => {
  it('are refused when disabled (production)', async () => {
    t.ctx.config.enableDemoAccounts = false;
    try {
      const res = await t.api('POST', '/api/auth/demo-login', { body: { accountId: 'driver-1' } });
      assert.equal(res.status, 403);
      const list = await t.api('GET', '/api/demo-accounts');
      assert.deepEqual(list.body.data.accounts, []);
    } finally {
      t.ctx.config.enableDemoAccounts = true;
    }
  });
});
