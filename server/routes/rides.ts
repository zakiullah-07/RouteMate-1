import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import { resolveLocationCoords } from '../../src/data/mockData';
import type { TripStage } from '../../src/types/routemate';
import type { AppContext } from '../context';
import type { RideRecord } from '../domain';
import { ApiError, asyncHandler, conflict, forbidden, notFound, ok, parse, requireAuth } from '../http/core';
import { enforceRateLimit, isVerifiedDriver, rideParticipantIds } from '../services/access';
import { toClientRide, toDriverBooking, toPassengerBooking, toPublicDriver } from '../views';
import { assertPhoneVerified, isAdminSession, type Guards } from './middleware';

export const geoPoint = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

const STAGE_ORDER: TripStage[] = ['scheduled', 'driver_on_way', 'driver_arrived', 'in_progress', 'completed'];
const STAGE_LABELS: Record<TripStage, string> = {
  scheduled: 'Scheduled',
  driver_on_way: 'Driver on the Way',
  driver_arrived: 'Driver Arrived at Pickup',
  in_progress: 'Trip In Progress',
  completed: 'Completed',
};
const TRACKABLE_STAGES: TripStage[] = ['driver_on_way', 'driver_arrived', 'in_progress'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function registerRideRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  async function loadRideForDriver(rideId: string, userId: string): Promise<RideRecord> {
    const ride = await ctx.repo.getRide(rideId);
    if (!ride) throw notFound('Ride not found.');
    if (ride.driver_id !== userId) throw forbidden('Only the ride driver can do this.');
    return ride;
  }

  async function publishRideEvent(ride: RideRecord, payload: Record<string, unknown>) {
    ctx.realtime.sendToUsers(await rideParticipantIds(ctx.repo, ride), payload);
  }

  // Public ride board. Live GPS positions only for the requester's own trips.
  app.get('/api/rides', asyncHandler(async (req, res) => {
    const viewer = req.auth?.user;
    const rides = await ctx.repo.listRides(viewer?.id);
    const myRideIds = new Set<string>();
    if (viewer) {
      for (const b of await ctx.repo.listBookingsByPassenger(viewer.id)) {
        if (b.status === 'confirmed') myRideIds.add(b.ride_id);
      }
    }
    const drivers = await ctx.repo.listUsersByIds([...new Set(rides.map((r) => r.driver_id))]);
    const activeDrivers = new Map(drivers.filter((d) => d.status === 'active').map((d) => [d.id, d]));
    const visible = rides.filter(
      (r) => activeDrivers.has(r.driver_id) || r.driver_id === viewer?.id || myRideIds.has(r.id)
    );
    const driversById = Object.fromEntries([...activeDrivers.values()].map((d) => [d.id, toPublicDriver(d)]));
    ok(res, {
      rides: visible.map((r) => toClientRide(r, r.driver_id === viewer?.id || myRideIds.has(r.id))),
      driversById,
    });
  }));

  // Only admin-verified drivers with all 4 approved KYC documents can offer rides.
  app.post('/api/rides', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    if (!isVerifiedDriver(user)) {
      throw forbidden(
        'Only admin-verified drivers with approved CNIC, License, Vehicle Card, and Face Verification can offer rides.',
        'DRIVER_NOT_VERIFIED'
      );
    }
    assertPhoneVerified(ctx, user);
    const body = parse(
      z.object({
        driverName: z.string().trim().max(80).optional(),
        ride_type: z.enum(['inter_city', 'intra_city']).optional(),
        start_location: z.string().trim().min(1, 'Start location and destination are required.').max(100),
        destination: z.string().trim().min(1, 'Start location and destination are required.').max(100),
        start_coords: geoPoint.optional(),
        dest_coords: geoPoint.optional(),
        waypoints: z
          .array(z.object({ name: z.string().trim().min(1).max(80), eta: z.string().trim().max(20).optional(), coords: geoPoint.optional() }))
          .max(10)
          .optional(),
        ride_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        departure_time: z.string().trim().max(20).optional(),
        is_recurring: z.boolean().optional(),
        total_seats: z.coerce.number().int().min(1, 'Total seats must be between 1 and 4.').max(4, 'Total seats must be between 1 and 4.'),
        fare_per_seat: z.coerce
          .number()
          .int()
          .min(50, 'Fare per seat must be between PKR 50 and PKR 50,000.')
          .max(50000, 'Fare per seat must be between PKR 50 and PKR 50,000.'),
        notes: z.string().trim().max(300).optional(),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `post-ride:${user.id}`, 30, 24 * 60 * 60 * 1000, 'Daily ride posting limit reached.');

    const rideDate = body.ride_date ?? todayIso();
    const maxDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (rideDate < yesterday || rideDate > maxDate) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ride date must be today or within the next 60 days.');
    }

    let driver = user;
    if (body.driverName && body.driverName.length >= 3 && body.driverName !== user.full_name) {
      driver = (await ctx.repo.updateUser(user.id, { full_name: body.driverName }))!;
    }

    const ride = await ctx.repo.createRide({
      id: `ride-${crypto.randomUUID()}`,
      driver_id: user.id,
      ride_type: body.ride_type ?? 'intra_city',
      start_location: body.start_location,
      destination: body.destination,
      start_coords: body.start_coords ?? resolveLocationCoords(body.start_location),
      dest_coords: body.dest_coords ?? resolveLocationCoords(body.destination),
      waypoints: (body.waypoints ?? []).map((w) => ({
        name: w.name,
        eta: w.eta || 'TBD',
        coords: w.coords ?? resolveLocationCoords(w.name),
      })),
      ride_date: rideDate,
      departure_time: body.departure_time || '08:00 AM',
      is_recurring: Boolean(body.is_recurring),
      total_seats: body.total_seats,
      available_seats: body.total_seats,
      fare_per_seat: body.fare_per_seat,
      status: 'active',
      trip_stage: 'scheduled',
      notes: body.notes || undefined,
    });

    const [notification] = await ctx.notifier.notify([
      {
        user_id: user.id,
        ride_id: ride.id,
        type: 'ride_reminder',
        title: 'Ride Published Live',
        message: `Your ${ride.start_location} → ${ride.destination} ride (${ride.departure_time}) with ${ride.total_seats} seats is now visible to commuters.`,
      },
    ]);
    ok(res, { ride: toClientRide(ride, true), driver: toPublicDriver(driver), notification }, 201);
  }));

  app.patch('/api/rides/:id', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const ride = await ctx.repo.getRide(String(req.params.id));
    if (!ride) throw notFound('Ride not found.');
    if (ride.driver_id !== user.id && !isAdminSession(ctx, req)) throw forbidden();
    const body = parse(
      z.object({
        notes: z.string().trim().max(300).optional(),
        fare_per_seat: z.coerce.number().int().min(50).max(50000).optional(),
        total_seats: z.unknown().optional(),
        status: z.enum(['completed']).optional(),
      }),
      req.body
    );
    if (body.total_seats !== undefined) {
      throw conflict('Seat count cannot be changed after posting. Cancel and re-post the ride instead.', 'SEATS_IMMUTABLE');
    }
    if (body.fare_per_seat !== undefined && (await ctx.repo.rideHasConfirmedBookings(ride.id))) {
      throw conflict('Fare and seat count cannot be modified after passengers have confirmed bookings.', 'FARE_LOCKED');
    }
    const now = new Date().toISOString();
    const updated = await ctx.repo.updateRide(ride.id, {
      notes: body.notes ?? undefined,
      fare_per_seat: body.fare_per_seat,
      ...(body.status === 'completed'
        ? { status: 'completed' as const, trip_stage: 'completed' as const, stage_updated_at: now, completed_at: now }
        : {}),
    });
    ok(res, { ride: toClientRide(updated!, true) });
  }));

  // Driver cancels the whole ride: all passengers notified, wallet payments refunded.
  app.post('/api/rides/:id/cancel', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const result = await ctx.repo.cancelRide(String(req.params.id), user.id);
    if (!result.ok) {
      if (result.code === 'RIDE_NOT_FOUND') throw notFound('Ride not found.');
      throw conflict('This ride has already started, finished or been cancelled.', 'RIDE_CLOSED');
    }
    const { ride, cancelled } = result;
    for (const b of cancelled) ctx.realtime.closeRoom(b.id);
    await ctx.notifier.notify(
      cancelled.map((b) => ({
        user_id: b.passenger_id,
        ride_id: ride.id,
        booking_id: b.id,
        type: 'booking_cancelled' as const,
        title: 'Ride Cancelled by Driver',
        message: `${user.full_name} cancelled the ${ride.start_location} → ${ride.destination} ride (${ride.departure_time}).${
          b.payment_status === 'refunded' ? ` PKR ${b.total_fare_pkr.toLocaleString()} was refunded to your wallet.` : ''
        }`,
      }))
    );
    ctx.realtime.sendToUsers(
      cancelled.map((b) => b.passenger_id),
      { type: 'trip:stage', ride: toClientRide(ride, false) }
    );
    ok(res, { ride: toClientRide(ride, true), cancelledBookings: cancelled.length });
  }));

  // My Rides + Driver "Seat Confirmed" hub. Phone numbers only for confirmed bookings.
  app.get('/api/my-rides', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const myBookings = await ctx.repo.listBookingsByPassenger(user.id);
    const bookedRides = await Promise.all([...new Set(myBookings.map((b) => b.ride_id))].map((id) => ctx.repo.getRide(id)));
    const rideById = new Map(bookedRides.filter(Boolean).map((r) => [r!.id, r!]));
    const driverIds = [...new Set([...rideById.values()].map((r) => r.driver_id))];
    const driversById = new Map((await ctx.repo.listUsersByIds(driverIds)).map((d) => [d.id, d]));

    const bookings = myBookings.map((b) => {
      const ride = rideById.get(b.ride_id);
      const driver = ride ? driversById.get(ride.driver_id) : undefined;
      return toPassengerBooking(b, { driver_phone: driver?.phone_whatsapp, passenger_name: user.full_name });
    });

    const myRides = await ctx.repo.listRidesByDriver(user.id);
    const driverRaw = await ctx.repo.listBookingsForRides(myRides.map((r) => r.id));
    const passengers = new Map(
      (await ctx.repo.listUsersByIds([...new Set(driverRaw.map((b) => b.passenger_id))])).map((p) => [p.id, p])
    );
    const driverBookings = driverRaw.map((b) => toDriverBooking(b, { passenger: passengers.get(b.passenger_id), driver: user }));
    ok(res, { bookings, driverBookings });
  }));

  // Trip stages move forward only. Starting the trip can verify a passenger's pickup PIN.
  app.post('/api/rides/:id/stage', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const ride = await loadRideForDriver(String(req.params.id), user.id);
    const body = parse(
      z.object({
        stage: z.enum(['scheduled', 'driver_on_way', 'driver_arrived', 'in_progress', 'completed'], { error: 'Invalid trip stage.' }),
        bookingPin: z.string().max(8).optional(),
      }),
      req.body
    );
    if (ride.status === 'cancelled') throw conflict('This ride was cancelled.', 'RIDE_CLOSED');
    const current = ride.trip_stage ?? 'scheduled';
    if (STAGE_ORDER.indexOf(body.stage) <= STAGE_ORDER.indexOf(current)) {
      throw conflict(`Trip cannot move backward from "${STAGE_LABELS[current]}" to "${STAGE_LABELS[body.stage]}".`, 'STAGE_ORDER');
    }

    const confirmed = await ctx.repo.listConfirmedBookingsForRide(ride.id);
    if (body.stage === 'in_progress' && body.bookingPin?.trim()) {
      await enforceRateLimit(ctx.repo, `pin:ride:${ride.id}`, 10, 10 * 60 * 1000, 'Too many PIN attempts. Please wait {retry} seconds.');
      const pin = body.bookingPin.trim();
      const matched = confirmed.find(
        (b) => b.ride_pin.length === pin.length && crypto.timingSafeEqual(Buffer.from(b.ride_pin), Buffer.from(pin))
      );
      if (!matched) {
        throw new ApiError(401, 'PIN_INVALID', 'Invalid 4-digit Passenger Ride PIN. Please check with your passenger.');
      }
      await ctx.repo.updateBooking(matched.id, { pin_verified_at: new Date().toISOString() });
    }

    const now = new Date().toISOString();
    const updated = await ctx.repo.updateRide(ride.id, {
      trip_stage: body.stage,
      stage_updated_at: now,
      ...(body.stage === 'completed' ? { status: 'completed' as const, completed_at: now } : {}),
    });

    await ctx.notifier.notify(
      confirmed.map((b) => ({
        user_id: b.passenger_id,
        ride_id: ride.id,
        booking_id: b.id,
        type: 'trip_stage' as const,
        title: `${STAGE_LABELS[body.stage]} · ${ride.start_location} → ${ride.destination}`,
        message: `${user.full_name} updated your trip status to "${STAGE_LABELS[body.stage]}".`,
      }))
    );
    await publishRideEvent(updated!, { type: 'trip:stage', ride: toClientRide(updated!, true) });
    ok(res, { ride: toClientRide(updated!, true) });
  }));

  // Live GPS from the driver, only while the trip is underway.
  app.post('/api/rides/:id/location', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const ride = await loadRideForDriver(String(req.params.id), user.id);
    const body = parse(
      z.object({
        lat: z.number({ error: 'Valid GPS coordinates (lat, lng) are required.' }).finite().min(-90).max(90),
        lng: z.number({ error: 'Valid GPS coordinates (lat, lng) are required.' }).finite().min(-180).max(180),
        heading: z.number().finite().min(0).max(360).optional(),
      }),
      req.body
    );
    if (!TRACKABLE_STAGES.includes(ride.trip_stage ?? 'scheduled') || ride.status === 'completed' || ride.status === 'cancelled') {
      throw conflict('Live location can only be shared while the trip is underway.', 'TRIP_NOT_ACTIVE');
    }
    const location = { lat: body.lat, lng: body.lng, heading: body.heading, updated_at: new Date().toISOString() };
    const updated = await ctx.repo.updateRide(ride.id, { live_driver_location: location });
    await publishRideEvent(updated!, { type: 'ride:location', rideId: ride.id, location });
    ok(res, { location });
  }));

  app.get('/api/rides/:id/tracking', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const ride = await ctx.repo.getRide(String(req.params.id));
    if (!ride) throw notFound('Ride not found.');
    const participant =
      ride.driver_id === user.id || (await ctx.repo.hasConfirmedBooking(ride.id, user.id)) || isAdminSession(ctx, req);
    if (!participant) throw forbidden('Forbidden: Confirmed trip participants only.');
    ok(res, {
      ride_id: ride.id,
      trip_stage: ride.trip_stage ?? 'scheduled',
      stage_updated_at: ride.stage_updated_at,
      live_driver_location: ride.live_driver_location,
      start_coords: ride.start_coords,
      dest_coords: ride.dest_coords,
    });
  }));
}
