import type { Repository } from '../db/repository';
import type { BookingRecord, RideRecord, UserRecord } from '../domain';
import { ApiError, forbidden, notFound, tooManyRequests } from '../http/core';

export interface ChatAccess {
  booking: BookingRecord;
  ride: RideRecord;
  role: 'driver' | 'passenger';
}

/** Chat and phone numbers are only for the confirmed passenger and that ride's driver. */
export async function checkChatAccess(repo: Repository, userId: string, bookingId: string): Promise<ChatAccess> {
  const booking = await repo.getBooking(bookingId);
  if (!booking) throw notFound('Booking not found.');
  const ride = await repo.getRide(booking.ride_id);
  if (!ride) throw notFound('Associated ride not found.');
  const role = booking.passenger_id === userId ? 'passenger' : ride.driver_id === userId ? 'driver' : null;
  if (!role) throw forbidden('Only the confirmed passenger and the ride driver can access this chat.');
  if (booking.status !== 'confirmed') {
    throw new ApiError(403, 'BOOKING_NOT_CONFIRMED', 'In-app chat and phone sharing are only available for confirmed bookings.');
  }
  return { booking, ride, role };
}

/** Driver + confirmed passengers of a ride: the only people who get its live events. */
export async function rideParticipantIds(repo: Repository, ride: RideRecord): Promise<string[]> {
  const bookings = await repo.listConfirmedBookingsForRide(ride.id);
  return [ride.driver_id, ...bookings.map((b) => b.passenger_id)];
}

export function isVerifiedDriver(user: UserRecord): boolean {
  return (
    user.role === 'driver_and_passenger' &&
    user.is_verified &&
    user.driver_verification_status === 'approved' &&
    Boolean(user.cnic_verified && user.license_verified && user.vehicle_card_verified && user.face_verified)
  );
}

/** Shared (multi-instance) fixed-window limit backed by the database. */
export async function enforceRateLimit(
  repo: Repository,
  key: string,
  max: number,
  windowMs: number,
  message: string
): Promise<void> {
  const now = new Date();
  const { hits, resetAt } = await repo.hitRateLimit(key, windowMs, now);
  if (hits > max) {
    const retry = Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
    throw tooManyRequests(message.replace('{retry}', String(retry)), retry);
  }
}
