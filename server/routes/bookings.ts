import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import { resolveLocationCoords } from '../../src/data/mockData';
import type { AppContext } from '../context';
import { ApiError, asyncHandler, badRequest, clientIp, conflict, forbidden, notFound, ok, parse, requireAuth } from '../http/core';
import { checkChatAccess, enforceRateLimit } from '../services/access';
import { normalisePakistaniPhone } from '../services/auth';
import type { NewNotification } from '../services/notifier';
import { toClientRide, toDriverBooking, toPassengerBooking, toPublicDriver } from '../views';
import { assertPhoneVerified, type Guards } from './middleware';
import { geoPoint } from './rides';

const MAX_PIN_ATTEMPTS = 5;

export function registerBookingRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  // Atomic seat booking + driver SMS + chat unlock + mutual phone reveal.
  app.post('/api/bookings', requireUser, asyncHandler(async (req, res) => {
    let { user } = requireAuth(req);
    assertPhoneVerified(ctx, user);
    const body = parse(
      z.object({
        rideId: z.string().min(1).max(100),
        pickupStop: z.string().trim().max(100).optional(),
        pickupCoords: geoPoint.optional(),
        seatsBooked: z.coerce.number().int().min(1, 'Requested seats must be between 1 and 4.').max(4, 'Requested seats must be between 1 and 4.'),
        paymentMethod: z.enum(['online', 'cash', 'wallet']).default('cash'),
        paymentChannel: z.enum(['jazzcash', 'easypaisa', 'bank_raast']).optional(),
        paymentReference: z.string().trim().max(60).optional(),
        passengerName: z.string().trim().max(80).optional(),
      }),
      req.body
    );
    if (!ctx.config.paymentMethods.includes(body.paymentMethod)) {
      throw badRequest(
        `${body.paymentMethod === 'wallet' ? 'Wallet' : 'Online'} payment is not available yet. Please choose Cash to Driver.`,
        'PAYMENT_METHOD_UNAVAILABLE'
      );
    }
    await enforceRateLimit(ctx.repo, `book:${user.id}`, 20, 60 * 60 * 1000, 'Too many bookings in a short time. Please try later.');

    if (body.passengerName && body.passengerName.length >= 3 && body.passengerName !== user.full_name) {
      user = (await ctx.repo.updateUser(user.id, { full_name: body.passengerName }))!;
    }

    const rideForCoords = await ctx.repo.getRide(body.rideId);
    if (!rideForCoords) throw conflict('Car Full: Not enough seats remaining on this ride.', 'CAR_FULL');
    const pickupStop = (body.pickupStop || rideForCoords.start_location).slice(0, 100);
    const pickupCoords =
      body.pickupCoords ?? resolveLocationCoords(pickupStop, rideForCoords.start_coords ?? { lat: 33.6844, lng: 73.0479 });

    const result = await ctx.repo.bookSeat({
      bookingId: `booking-${crypto.randomUUID()}`,
      rideId: body.rideId,
      passengerId: user.id,
      pickupStop,
      pickupCoords,
      seats: body.seatsBooked,
      method: body.paymentMethod,
      channel: body.paymentMethod === 'online' ? body.paymentChannel ?? 'jazzcash' : undefined,
      reference: body.paymentMethod === 'online' ? body.paymentReference || undefined : undefined,
      ridePin: crypto.randomInt(0, 10_000).toString().padStart(4, '0'),
      shareToken: crypto.randomBytes(24).toString('hex'),
    });
    if (!result.ok) {
      switch (result.code) {
        case 'RIDE_NOT_FOUND':
        case 'CAR_FULL':
          throw conflict('Car Full: Not enough seats remaining on this ride.', 'CAR_FULL');
        case 'RIDE_CLOSED':
          throw conflict('This ride is no longer taking bookings.', 'RIDE_CLOSED');
        case 'OWN_RIDE':
          throw badRequest('Drivers cannot book a seat on their own ride.', 'OWN_RIDE');
        case 'DUPLICATE_BOOKING':
          throw conflict('You already have a confirmed seat on this ride.', 'DUPLICATE_BOOKING');
        case 'INSUFFICIENT_FUNDS':
          throw new ApiError(
            402,
            'INSUFFICIENT_FUNDS',
            `Insufficient wallet balance (PKR ${result.balance!.toLocaleString()} available, PKR ${result.required!.toLocaleString()} required).`
          );
      }
    }
    const { booking, ride, passengerBalance } = result;
    const driver = (await ctx.repo.getUserById(ride.driver_id))!;
    const payLabel =
      booking.payment_method === 'wallet'
        ? 'RouteMate Wallet (Paid)'
        : booking.payment_method === 'online'
          ? `Online (${booking.payment_channel?.toUpperCase()}${booking.payment_reference ? ` Ref: ${booking.payment_reference}` : ''}, unverified)`
          : 'Cash to Driver';

    const smsBody = `RouteMate Seat Confirmed: ${user.full_name} booked ${booking.seats_booked} seat(s) from ${pickupStop} (${ride.start_location} -> ${ride.destination}, ${ride.departure_time}). Fare: PKR ${booking.total_fare_pkr} (${payLabel}). Passenger Mobile: ${user.phone_whatsapp}. Open RouteMate to chat.`;
    const sms = driver.phone_e164
      ? await ctx.sms.send({ toE164: driver.phone_e164, message: smsBody, purpose: 'booking_alert', recipientUserId: driver.id, bookingId: booking.id })
      : { delivered: false };
    const smsStatus = sms.delivered ? 'sent_gateway' : 'queued_local_sms';
    await ctx.repo.updateBooking(booking.id, { sms_dispatch_status: smsStatus });
    booking.sms_dispatch_status = smsStatus;

    await ctx.repo.addMessage({
      id: `msg-${crypto.randomUUID()}`,
      booking_id: booking.id,
      sender_id: user.id,
      sender_name: user.full_name,
      sender_role: 'passenger',
      message: `Assalam-o-Alaikum ${driver.full_name}, I have confirmed ${booking.seats_booked} seat(s) from ${pickupStop}.`,
      created_at: new Date().toISOString(),
    });

    const passengerNotes: NewNotification[] = [
      {
        user_id: user.id,
        ride_id: ride.id,
        booking_id: booking.id,
        type: 'booking_confirmed',
        title: `Seat Confirmed · ${ride.start_location} → ${ride.destination}`,
        message: `You booked ${booking.seats_booked} seat(s) from ${pickupStop} with ${driver.full_name} at ${ride.departure_time} (PKR ${booking.total_fare_pkr.toLocaleString()}). Driver mobile (${driver.phone_whatsapp}) & in-app chat are now unlocked.`,
        sms_preview: `Driver SMS Alert: Seat confirmed & added to ${driver.full_name}'s Driver Profile.`,
      },
    ];
    const driverNotes: NewNotification[] = [
      {
        user_id: driver.id,
        ride_id: ride.id,
        booking_id: booking.id,
        type: 'sms_booking_alert',
        title: `Seat Confirmed · ${user.full_name} (${booking.seats_booked} seat${booking.seats_booked > 1 ? 's' : ''})`,
        message: `${user.full_name} confirmed ${booking.seats_booked} seat(s) at ${pickupStop}. Passenger mobile (${user.phone_whatsapp}) and live in-app chat are unlocked in your Driver Profile.`,
        sms_preview: smsBody,
      },
    ];
    if (ride.available_seats === 0) {
      passengerNotes.unshift({
        user_id: user.id,
        ride_id: ride.id,
        type: 'car_full',
        title: 'Car Full!',
        message: `${driver.full_name}'s ${ride.departure_time} ride (${ride.start_location} → ${ride.destination}) has reached 0 seats left.`,
      });
      driverNotes.unshift({
        user_id: driver.id,
        ride_id: ride.id,
        type: 'car_full',
        title: 'Your Car Is Full!',
        message: `All ${ride.total_seats} seats on ${ride.start_location} → ${ride.destination} (${ride.departure_time}) are confirmed.`,
      });
    }
    const createdPassengerNotes = await ctx.notifier.notify(passengerNotes);
    await ctx.notifier.notify(driverNotes);

    ok(
      res,
      {
        booking: toPassengerBooking(booking, { driver_phone: driver.phone_whatsapp, passenger_name: user.full_name }),
        ride: toClientRide(ride, true),
        notifications: createdPassengerNotes,
        wallet_balance_pkr: passengerBalance,
      },
      201
    );
  }));

  app.post('/api/bookings/:id/cancel', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const result = await ctx.repo.cancelBooking(String(req.params.id), user.id, 'passenger');
    if (!result.ok) {
      if (result.code === 'RIDE_COMPLETED') throw badRequest('Completed rides cannot be cancelled.', 'RIDE_COMPLETED');
      throw notFound('Active booking not found.');
    }
    const { booking, ride, passengerBalance, refunded } = result;
    ctx.realtime.closeRoom(booking.id);
    const [notification] = await ctx.notifier.notify([
      {
        user_id: user.id,
        ride_id: booking.ride_id,
        type: 'booking_cancelled',
        title: 'Seat Cancelled',
        message: `Your seat reservation from ${booking.pickup_stop} was cancelled${
          refunded
            ? ` and PKR ${booking.total_fare_pkr.toLocaleString()} was refunded to your wallet.`
            : ' and released back to the ride pool.'
        }`,
      },
    ]);
    if (ride) {
      await ctx.notifier.notify([
        {
          user_id: ride.driver_id,
          ride_id: booking.ride_id,
          type: 'booking_cancelled',
          title: 'Seat Released by Passenger',
          message: `${user.full_name} cancelled ${booking.seats_booked} seat(s) from ${booking.pickup_stop}. Phone & chat access closed.`,
        },
      ]);
    }
    ok(res, {
      booking: toPassengerBooking(booking),
      ride: ride ? toClientRide(ride, false) : null,
      notification,
      wallet_balance_pkr: passengerBalance,
    });
  }));

  app.get('/api/bookings/:id/messages', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const access = await checkChatAccess(ctx.repo, user.id, String(req.params.id));
    const [driver, passenger] = await Promise.all([
      ctx.repo.getUserById(access.ride.driver_id),
      ctx.repo.getUserById(access.booking.passenger_id),
    ]);
    const messages = (await ctx.repo.listMessages(access.booking.id)).map(({ client_msg_id: _o, ...m }) => m);
    ok(res, {
      messages,
      driverPhone: driver?.phone_whatsapp,
      passengerPhone: passenger?.phone_whatsapp,
      counterpartName: access.role === 'driver' ? passenger?.full_name ?? 'Passenger' : driver?.full_name ?? 'Driver',
      counterpartPhone: access.role === 'driver' ? passenger?.phone_whatsapp : driver?.phone_whatsapp,
    });
  }));

  app.post('/api/bookings/:id/messages', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const access = await checkChatAccess(ctx.repo, user.id, String(req.params.id));
    const body = parse(
      z.object({
        message: z.string().trim().min(1, 'Message must be between 1 and 800 characters.').max(800, 'Message must be between 1 and 800 characters.'),
        clientMsgId: z.string().regex(/^[\w-]{1,64}$/).optional(),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `chat:${user.id}`, 30, 60 * 1000, 'You are sending messages too quickly.');
    const { message } = await ctx.repo.addMessage({
      id: `msg-${crypto.randomUUID()}`,
      booking_id: access.booking.id,
      sender_id: user.id,
      sender_name: user.full_name,
      sender_role: access.role,
      message: body.message,
      client_msg_id: body.clientMsgId,
      created_at: new Date().toISOString(),
    });
    ctx.realtime.broadcastChat(access.booking.id, message, body.clientMsgId);
    const { client_msg_id: _omit, ...publicMessage } = message;
    ok(res, { message: publicMessage }, 201);
  }));

  // Driver confirms the passenger's 4-digit pickup PIN. Locked after 5 wrong tries.
  app.post('/api/bookings/:id/verify-pin', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const booking = await ctx.repo.getBooking(String(req.params.id));
    if (!booking) throw notFound('Booking not found.');
    const ride = await ctx.repo.getRide(booking.ride_id);
    if (!ride || ride.driver_id !== user.id) throw forbidden('Only the ride driver can verify a passenger pickup PIN.');
    if (booking.status !== 'confirmed') throw badRequest('Booking is not confirmed.');
    if (booking.pin_verified_at) {
      return ok(res, { verified: true, booking: toDriverBooking(booking, { driver: user }) });
    }
    if (booking.pin_attempts >= MAX_PIN_ATTEMPTS) {
      throw new ApiError(429, 'PIN_LOCKED', 'Too many wrong PINs. Ask the passenger to contact RouteMate support.');
    }
    const { pin } = parse(z.object({ pin: z.string().max(10) }), req.body);
    const clean = pin.replace(/\D/g, '');
    const matches =
      clean.length === booking.ride_pin.length && crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(booking.ride_pin));
    if (!matches) {
      await ctx.repo.updateBooking(booking.id, { pin_attempts: booking.pin_attempts + 1 });
      throw new ApiError(401, 'PIN_INVALID', `Incorrect 4-digit Ride PIN. ${MAX_PIN_ATTEMPTS - booking.pin_attempts - 1} attempt(s) left.`);
    }
    const updated = await ctx.repo.updateBooking(booking.id, { pin_verified_at: new Date().toISOString() });
    await ctx.notifier.notify([
      {
        user_id: booking.passenger_id,
        ride_id: ride.id,
        booking_id: booking.id,
        type: 'trip_stage',
        title: 'Pickup PIN Verified',
        message: `${user.full_name} verified your 4-digit pickup PIN. Have a safe journey!`,
      },
    ]);
    const passenger = await ctx.repo.getUserById(booking.passenger_id);
    ok(res, { verified: true, booking: toDriverBooking(updated!, { passenger: passenger ?? undefined, driver: user }) });
  }));

  // SOS: alerts every admin (in-app + push), texts the user's emergency contact with the live trip link.
  app.post('/api/bookings/:id/sos', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const booking = await ctx.repo.getBooking(String(req.params.id));
    if (!booking || booking.status !== 'confirmed') throw notFound('Active confirmed booking not found.');
    const ride = await ctx.repo.getRide(booking.ride_id);
    if (!ride) throw notFound('Ride not found.');
    if (booking.passenger_id !== user.id && ride.driver_id !== user.id) throw forbidden();
    const body = parse(
      z.object({
        lat: z.number().finite().min(-90).max(90).optional(),
        lng: z.number().finite().min(-180).max(180).optional(),
        note: z.string().trim().max(300).optional(),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `sos:${user.id}`, 5, 10 * 60 * 1000, 'SOS already sent. Our team has been alerted.');

    const driver = await ctx.repo.getUserById(ride.driver_id);
    const alert = {
      id: `sos-${crypto.randomUUID()}`,
      booking_id: booking.id,
      ride_id: ride.id,
      triggered_by_user_id: user.id,
      triggered_by_name: user.full_name,
      route_summary: `${ride.start_location} → ${ride.destination} (Pickup: ${booking.pickup_stop})`,
      lat: body.lat,
      lng: body.lng,
      note: body.note || undefined,
      created_at: new Date().toISOString(),
    };
    await ctx.repo.createSafetyAlert(alert);
    await ctx.repo.addAudit({ actor_id: user.id, action: 'safety.sos_triggered', target_type: 'booking', target_id: booking.id, ip: clientIp(req) });

    const admins = await ctx.repo.listAdmins();
    await ctx.notifier.notify(
      admins.map((a) => ({
        user_id: a.id,
        ride_id: ride.id,
        booking_id: booking.id,
        type: 'sos_alert' as const,
        title: `URGENT SOS · ${user.full_name}`,
        message: `Safety SOS triggered on ${ride.start_location} → ${ride.destination} (${driver?.car_model ?? 'Car'} · ${driver?.plate_number ?? 'Plate N/A'}).`,
      }))
    );
    ctx.realtime.sendToUsers(admins.map((a) => a.id), { type: 'safety:sos', alert });

    let emergencyContactNotified = false;
    if (user.emergency_contact_phone && ctx.config.appUrl) {
      const contact = normalisePakistaniPhone(user.emergency_contact_phone);
      if (contact) {
        const sent = await ctx.sms.send({
          toE164: contact.e164,
          message: `RouteMate SOS: ${user.full_name} raised an emergency alert during a ride (${ride.start_location} → ${ride.destination}). Live trip: ${ctx.config.appUrl}/?track=${booking.live_share_token}`,
          purpose: 'sos',
          bookingId: booking.id,
        });
        emergencyContactNotified = sent.delivered;
      }
    }

    ok(
      res,
      {
        alert,
        liveShareToken: booking.live_share_token,
        emergencyContact:
          user.emergency_contact_phone && user.emergency_contact_name
            ? { name: user.emergency_contact_name, phone: user.emergency_contact_phone }
            : null,
        emergencyContactNotified,
      },
      201
    );
  }));

  // Reviews: only the passenger of a completed, confirmed ride; one per booking.
  app.post('/api/ratings', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const body = parse(
      z.object({
        bookingId: z.string().min(1).max(100),
        stars: z.coerce.number().int().min(1, 'Rating must be between 1 and 5 stars.').max(5, 'Rating must be between 1 and 5 stars.'),
        comment: z.string().trim().max(300).optional(),
      }),
      req.body
    );
    const result = await ctx.repo.submitRating(body.bookingId, user.id, body.stars, body.comment || undefined);
    if (!result.ok) {
      switch (result.code) {
        case 'BOOKING_NOT_FOUND':
          throw notFound('Booking not found.');
        case 'NOT_CONFIRMED':
          throw badRequest('Cancelled bookings cannot be reviewed.');
        case 'RIDE_NOT_COMPLETED':
          throw badRequest('Reviews are only allowed after the ride is completed.', 'RIDE_NOT_COMPLETED');
        case 'ALREADY_RATED':
          throw conflict('You have already submitted a review for this ride.', 'ALREADY_RATED');
      }
    }
    ok(res, {
      booking: toPassengerBooking(result.booking),
      driver: result.driver ? toPublicDriver(result.driver) : null,
    });
  }));
}
