import type express from 'express';
import type { SafetyTrackPayload } from '../../src/types/routemate';
import type { AppContext } from '../context';
import { asyncHandler, notFound, ok } from '../http/core';

/**
 * Public trip link for family/friends (no login). Unguessable 192-bit token.
 * Shows only first name, car and route; the live position is shown only while
 * the trip is active, and the link stops working a while after the trip ends.
 */
export function registerSafetyRoutes(app: express.Router, ctx: AppContext) {
  app.get('/api/safety/track/:shareToken', asyncHandler(async (req, res) => {
    const token = String(req.params.shareToken ?? '').trim();
    if (!/^[a-f0-9]{32,64}$/i.test(token)) throw notFound('Invalid or expired trip share link.');
    const booking = await ctx.repo.getBookingByShareToken(token);
    if (!booking || booking.status !== 'confirmed') throw notFound('Trip share link not found or expired.');
    const ride = await ctx.repo.getRide(booking.ride_id);
    if (!ride) throw notFound('Trip share link not found or expired.');

    const stage = ride.trip_stage ?? 'scheduled';
    const ended = ride.status === 'completed' || ride.status === 'cancelled' || stage === 'completed';
    if (ended) {
      const endedAt = new Date(ride.completed_at ?? ride.stage_updated_at ?? 0).getTime();
      if (Date.now() - endedAt > ctx.config.retention.shareLinkHours * 60 * 60 * 1000) {
        throw notFound('This trip has ended and the share link has expired.');
      }
    }
    const driver = await ctx.repo.getUserById(ride.driver_id);
    const payload: SafetyTrackPayload = {
      token,
      active: !ended,
      route_from: ride.start_location,
      route_to: ride.destination,
      pickup_stop: booking.pickup_stop,
      departure_time: ride.departure_time,
      trip_stage: stage,
      driver_first_name: driver ? driver.full_name.split(' ')[0] : 'Driver',
      driver_rating: driver?.rating ?? 5,
      car_model: driver?.car_model,
      car_color: driver?.car_color,
      plate_number: driver?.plate_number,
      start_coords: ride.start_coords,
      dest_coords: ride.dest_coords,
      pickup_coords: ended ? undefined : booking.pickup_coords,
      live_driver_location: ended ? undefined : ride.live_driver_location,
      updated_at: ride.live_driver_location?.updated_at ?? ride.stage_updated_at,
    };
    res.setHeader('Referrer-Policy', 'no-referrer');
    ok(res, { tracking: payload });
  }));
}
