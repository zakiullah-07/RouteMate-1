import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Car, MessageSquare, Phone, ShieldCheck, User } from 'lucide-react';
import { DriverAvatar } from './BrandMark';
import { Booking, PublicDriverProfile, Ride, UserProfile } from '../types/routemate';

interface ChatsInboxViewProps {
  currentUser: UserProfile;
  rides: Ride[];
  bookings: Booking[];
  driverBookings: Booking[];
  usersById: Record<string, PublicDriverProfile>;
  onOpenChat: (booking: Booking) => void;
  onBrowseRides: () => void;
}

export function ChatsInboxView({
  currentUser,
  rides,
  bookings,
  driverBookings,
  usersById,
  onOpenChat,
  onBrowseRides,
}: ChatsInboxViewProps) {
  // Combine passenger confirmed rides + driver confirmed seats without duplicates
  const seenIds = new Set<string>();
  const chatThreads: {
    booking: Booking;
    ride: Ride;
    role: 'passenger' | 'driver';
    counterpartName: string;
    counterpartAvatar?: string;
    counterpartPhone?: string;
  }[] = [];

  for (const b of bookings) {
    if (b.status !== 'confirmed' || seenIds.has(b.id)) continue;
    const ride = rides.find((r) => r.id === b.ride_id);
    if (!ride) continue;
    const driver = usersById[ride.driver_id];
    seenIds.add(b.id);
    chatThreads.push({
      booking: b,
      ride,
      role: 'passenger',
      counterpartName: driver?.full_name ?? 'Verified Driver',
      counterpartAvatar: driver?.avatar_url,
      counterpartPhone: b.driver_phone,
    });
  }

  for (const db of driverBookings) {
    if (db.status !== 'confirmed' || seenIds.has(db.id)) continue;
    const ride = rides.find((r) => r.id === db.ride_id);
    if (!ride) continue;
    seenIds.add(db.id);
    chatThreads.push({
      booking: db,
      ride,
      role: 'driver',
      counterpartName: db.passenger_name ?? 'Confirmed Passenger',
      counterpartAvatar: db.passenger_avatar,
      counterpartPhone: db.passenger_phone,
    });
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="bg-[#050A14] border border-slate-800 text-white rounded-3xl p-5 sm:p-7 shadow-lg shadow-slate-950/15">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#34D399]">
              Live In-App Coordination
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight mt-1.5">
              Confirmed Ride Chats ({chatThreads.length})
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed max-w-xl">
              Coordinate pickup stops and departure timings directly inside RouteMate with confirmed drivers
              and passengers. Contact numbers unlock automatically after confirmation.
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#059669] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5 text-white" />
          </div>
        </div>
      </div>

      {chatThreads.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-3xl p-7 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-[#059669] flex items-center justify-center mx-auto">
            <MessageSquare className="w-7 h-7" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#050A14]">
              No Active Chat Threads Yet
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-md mx-auto">
              Book a seat on any Within City or City-to-City ride (or accept bookings as a driver)
              to unlock instant live chat and phone numbers right here.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseRides}
            className="min-h-[46px] px-6 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Find a Ride to Chat</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {chatThreads.map(({ booking, ride, role, counterpartName, counterpartAvatar, counterpartPhone }) => (
            <motion.div
              key={booking.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white border border-slate-200/90 hover:border-[#059669] rounded-3xl p-4 sm:p-5 space-y-3.5 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <DriverAvatar name={counterpartName} avatarUrl={counterpartAvatar} size="md" />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-[#050A14] truncate">
                      {counterpartName}
                    </p>
                    <p className="text-xs font-semibold text-[#059669] inline-flex items-center gap-1 mt-0.5">
                      {role === 'driver' ? (
                        <>
                          <User className="w-3.5 h-3.5" />
                          <span>Your Passenger · {booking.seats_booked} seat(s)</span>
                        </>
                      ) : (
                        <>
                          <Car className="w-3.5 h-3.5" />
                          <span>Your Driver · {booking.seats_booked} seat(s)</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-xs font-bold px-2.5 py-1 rounded-lg bg-[#050A14] text-white shrink-0">
                  {ride.departure_time}
                </span>
              </div>

              <div className="bg-[#F4F6F9] border border-slate-200/80 rounded-2xl p-3 text-xs space-y-1">
                <p className="font-bold text-[#050A14] truncate">
                  {ride.start_location} → {ride.destination}
                </p>
                <p className="text-slate-600">
                  Pickup Stop: <strong className="text-[#050A14]">{booking.pickup_stop}</strong>
                </p>
                <p className="text-slate-700">
                  Payment:{' '}
                  <strong className="text-[#047857] uppercase">
                    {booking.payment_method === 'online'
                      ? `Online (${booking.payment_channel || 'JazzCash/Easypaisa'})`
                      : booking.payment_method === 'wallet'
                      ? 'RouteMate Wallet'
                      : 'Cash to Driver'}
                  </strong>{' '}
                  · <span className="font-mono font-bold">PKR {booking.total_fare_pkr.toLocaleString()}</span>
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenChat(booking)}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-600/20"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Open Live Chat</span>
                </button>
                {counterpartPhone && (
                  <a
                    href={`tel:${counterpartPhone.replace(/\s+/g, '')}`}
                    className="min-h-[46px] px-4 rounded-xl bg-[#06101F] hover:bg-slate-800 text-white text-xs font-mono font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>Call</span>
                  </a>
                )}
              </div>

              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                <span>
                  {counterpartPhone
                    ? `Verified Contact: ${counterpartPhone}`
                    : `Signed in as ${currentUser.full_name}`}
                </span>
              </p>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
