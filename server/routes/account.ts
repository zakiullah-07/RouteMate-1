import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../context';
import { asyncHandler, clientIp, forbidden, ok, parse, requireAuth, unauthorized } from '../http/core';
import { MAX_PASSWORD_LENGTH, verifyPassword } from '../security/passwords';
import { enforceRateLimit } from '../services/access';
import type { Guards } from './middleware';

export function registerAccountRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  /**
   * In-app account deletion (Google Play requirement).
   * Immediately: cancels the user's upcoming seats and rides (wallet refunds),
   * signs out every device and blocks login. After the retention window
   * (default 30 days) the retention job deletes documents and anonymises the account.
   */
  app.post('/api/account/delete', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const { password } = parse(z.object({ password: z.string().min(1, 'Enter your password to confirm.').max(MAX_PASSWORD_LENGTH) }), req.body);
    await enforceRateLimit(ctx.repo, `delete:${user.id}`, 5, 15 * 60 * 1000, 'Too many attempts. Please retry in {retry} seconds.');
    if (!(await verifyPassword(password, user.password_hash))) {
      throw unauthorized('Password is incorrect.', 'INVALID_CREDENTIALS');
    }
    if (user.role === 'admin') {
      throw forbidden('Admin accounts are removed by another administrator, not self-service.', 'ADMIN_SELF_DELETE');
    }

    for (const booking of await ctx.repo.listActiveBookingsForPassenger(user.id)) {
      const result = await ctx.repo.cancelBooking(booking.id, user.id, 'account_deleted');
      if (result.ok && result.ride) {
        ctx.realtime.closeRoom(booking.id);
        await ctx.notifier.notify([
          {
            user_id: result.ride.driver_id,
            ride_id: result.ride.id,
            booking_id: booking.id,
            type: 'booking_cancelled',
            title: 'Seat Released',
            message: `A passenger's seat (${booking.seats_booked}) from ${booking.pickup_stop} was released because they closed their account.`,
          },
        ]);
      }
    }

    for (const ride of await ctx.repo.listRidesByDriver(user.id)) {
      if (ride.status !== 'active' && ride.status !== 'full') continue;
      const result = await ctx.repo.cancelRide(ride.id, user.id);
      if (!result.ok) continue;
      for (const b of result.cancelled) {
        ctx.realtime.closeRoom(b.id);
      }
      await ctx.notifier.notify(
        result.cancelled.map((b) => ({
          user_id: b.passenger_id,
          ride_id: ride.id,
          booking_id: b.id,
          type: 'booking_cancelled' as const,
          title: 'Ride Cancelled',
          message: `Your ${ride.start_location} → ${ride.destination} ride (${ride.departure_time}) was cancelled by the driver.${
            b.payment_status === 'refunded' ? ` PKR ${b.total_fare_pkr.toLocaleString()} was refunded to your wallet.` : ''
          }`,
        }))
      );
    }

    await ctx.repo.updateUser(user.id, {
      status: 'deletion_pending',
      deletion_requested_at: new Date().toISOString(),
    });
    await ctx.repo.revokeUserSessions(user.id, 'account_deleted');
    await ctx.repo.deleteDeviceTokensForUser(user.id);
    ctx.realtime.disconnectUser(user.id);
    ctx.auth.clearRefreshCookie(res);
    await ctx.repo.addAudit({ actor_id: user.id, action: 'account.deletion_requested', target_type: 'user', target_id: user.id, ip: clientIp(req) });
    ok(res, { success: true, purgeAfterDays: ctx.config.retention.deletedAccountDays });
  }));

  // ---- Push notification devices (Firebase Cloud Messaging tokens) ----------
  app.post('/api/devices', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const body = parse(
      z.object({ token: z.string().min(20).max(4096), platform: z.enum(['android', 'ios', 'web']).default('android') }),
      req.body
    );
    await ctx.repo.upsertDeviceToken({ token: body.token, user_id: user.id, platform: body.platform });
    ok(res, { success: true }, 201);
  }));

  app.delete('/api/devices', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const { token } = parse(z.object({ token: z.string().min(1).max(4096) }), req.body);
    await ctx.repo.deleteDeviceToken(token, user.id);
    ok(res, { success: true });
  }));
}
