import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, BadgeCheck, Car, MapPin, Repeat, Star, Users } from 'lucide-react';
import { DriverAvatar } from './BrandMark';
import { PublicDriverProfile, Ride } from '../types/routemate';

interface RideCardProps {
  ride: Ride;
  driver: PublicDriverProfile;
  index?: number;
  alreadyBooked?: boolean;
  isOwnRide?: boolean;
  onSelect: (ride: Ride) => void;
}

export function RideCard({
  ride,
  driver,
  index = 0,
  alreadyBooked = false,
  isOwnRide = false,
  onSelect,
}: RideCardProps) {
  const isFull = ride.status === 'full' || ride.available_seats <= 0;

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.03, 0.16), ease: [0.16, 1, 0.3, 1] }}
      className={`bg-white border rounded-2xl p-4 sm:p-5 transition-all ${
        isFull
          ? 'border-slate-200 opacity-75'
          : alreadyBooked
          ? 'border-[#059669] shadow-sm shadow-emerald-950/5'
          : 'border-slate-200/90 hover:border-[#059669] hover:shadow-md hover:shadow-slate-900/5'
      }`}
    >
      {/* Top Row: Driver Identity & Departure Time + Fare */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <DriverAvatar name={driver.full_name} avatarUrl={driver.avatar_url} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="font-display text-base font-bold text-[#050A14] truncate">
                {driver.full_name}
              </h3>
              {driver.is_verified && (
                <BadgeCheck
                  className="w-4 h-4 text-[#059669] shrink-0"
                  aria-label="KYC & Face Verified Driver"
                />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600 mt-0.5 truncate">
              <span className="inline-flex items-center gap-1 font-bold text-[#050A14] tabular-nums">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {driver.rating.toFixed(1)}
              </span>
              {driver.org_badge && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#059669] font-semibold truncate">{driver.org_badge}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono text-sm sm:text-base font-bold text-[#050A14] tabular-nums">
            {ride.departure_time}
          </div>
          <div className="font-mono text-sm font-extrabold text-[#059669] tabular-nums mt-0.5">
            PKR {ride.fare_per_seat.toLocaleString()}
            <span className="text-[11px] font-sans font-medium text-slate-500"> /seat</span>
          </div>
        </div>
      </div>

      {/* Route Timeline */}
      <div className="mt-4 pt-3.5 border-t border-slate-100">
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center pt-1.5 shrink-0" aria-hidden="true">
            <div className="w-2.5 h-2.5 rounded-full bg-[#059669]" />
            <div className="w-0.5 h-6 bg-slate-200 my-1" />
            <MapPin className="w-3.5 h-3.5 text-[#050A14]" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#050A14] truncate">{ride.start_location}</p>
              <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                {ride.ride_type === 'inter_city' ? 'City-to-City' : 'Within City'}
              </span>
            </div>

            {ride.waypoints.length > 0 && (
              <p className="text-xs text-slate-500 truncate">
                Via {ride.waypoints.map((w) => w.name).join(' · ')}
              </p>
            )}

            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#050A14] truncate">{ride.destination}</p>
              {ride.is_recurring && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                  <Repeat className="w-3 h-3 text-[#059669]" />
                  Mon–Fri
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: Car Info · Seats · Single Primary CTA */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
          <Car className="w-4 h-4 text-[#059669] shrink-0" />
          <span className="truncate font-semibold text-[#050A14]">
            {driver.car_model ?? 'Sedan'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{driver.car_color ?? 'Silver'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono font-bold text-[#050A14] shrink-0">
            {driver.plate_number ?? 'ICT-000'}
          </span>
        </div>

        <div className="flex items-center gap-3 ml-auto">
          <div
            className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums whitespace-nowrap ${
              isFull ? 'text-slate-400' : 'text-[#059669]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              {isFull ? 'Car Full' : `${ride.available_seats}/${ride.total_seats} Seats`}
            </span>
          </div>

          <button
            type="button"
            disabled={isFull}
            onClick={() => onSelect(ride)}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
              isFull
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : alreadyBooked
                ? 'bg-[#050A14] hover:bg-slate-800 text-white cursor-pointer'
                : 'bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white cursor-pointer'
            }`}
          >
            <span>
              {isFull
                ? 'Car Full'
                : alreadyBooked
                ? 'Seat Booked'
                : isOwnRide
                ? 'View Ride'
                : 'Select Stop'}
            </span>
            {!isFull && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </motion.article>
  );
}
