import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck,
  Banknote,
  Calendar,
  Car,
  CheckCircle2,
  CreditCard,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Repeat,
  ShieldCheck,
  Star,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { resolveLocationCoords } from '../data/mockData';
import { DriverAvatar } from './BrandMark';
import { RouteMapWidget } from './RouteMapWidget';
import {
  Booking,
  GeoPoint,
  OnlinePaymentChannel,
  PaymentMethod,
  PublicDriverProfile,
  Ride,
  UserProfile,
} from '../types/routemate';

interface RideDetailsModalProps {
  ride: Ride | null;
  driver: PublicDriverProfile | null;
  currentUser: UserProfile;
  alreadyBookedStop?: string;
  quotaExceeded?: boolean;
  onClose: () => void;
  onConfirmSeat: (params: {
    rideId: string;
    pickupStop: string;
    pickupCoords?: GeoPoint;
    seatsBooked: number;
    paymentMethod: PaymentMethod;
    paymentChannel?: OnlinePaymentChannel;
    paymentReference?: string;
    passengerName: string;
  }) => Promise<{ booking?: Booking; driverPhone?: string } | null>;
  onGoToMyRides: () => void;
  onOpenChat?: (booking: Booking) => void;
}

const OTHER_STOP_VALUE = '__OTHER_CUSTOM_STOP__';

export function RideDetailsModal({
  ride,
  driver,
  currentUser,
  alreadyBookedStop,
  quotaExceeded = false,
  onClose,
  onConfirmSeat,
  onGoToMyRides,
  onOpenChat,
}: RideDetailsModalProps) {
  const [passengerName, setPassengerName] = useState<string>(currentUser.full_name || '');
  const [nameError, setNameError] = useState<string>('');
  const [selectedStop, setSelectedStop] = useState<string>('');
  const [customStopName, setCustomStopName] = useState<string>('');
  const [customStopError, setCustomStopError] = useState<string>('');
  const [customPinCoords, setCustomPinCoords] = useState<GeoPoint | undefined>(undefined);
  const [showRouteMap, setShowRouteMap] = useState(true);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [seatsCount, setSeatsCount] = useState<number>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentChannel, setPaymentChannel] = useState<OnlinePaymentChannel>('jazzcash');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<{
    booking?: Booking;
    stop: string;
    seats: number;
    fare: number;
    driverPhone?: string;
  } | null>(null);

  if (!ride || !driver) return null;

  const isOwnRide = ride.driver_id === currentUser.id;
  const isFull = ride.status === 'full' || ride.available_seats <= 0;

  const pickupOptions = [
    { name: ride.start_location, eta: ride.departure_time, kind: 'Start Point' },
    ...ride.waypoints.map((wp) => ({
      name: wp.name,
      eta: wp.eta,
      kind: 'Route Stop',
    })),
  ];

  const activeChoice = selectedStop || pickupOptions[0]?.name || ride.start_location;
  const isOtherSelected = activeChoice === OTHER_STOP_VALUE;
  const resolvedStopName = isOtherSelected
    ? customStopName.trim() || 'Custom Pickup Stop'
    : activeChoice;

  const effectiveSeats = Math.min(seatsCount, Math.max(1, ride.available_seats));
  const totalFare = effectiveSeats * ride.fare_per_seat;

  const handleBook = async () => {
    if (isFull || isOwnRide || submitting) return;
    setCustomStopError('');
    setNameError('');

    if (passengerName.trim().length < 3) {
      setNameError('Please enter your Passenger Name (at least 3 characters).');
      return;
    }

    if (isOtherSelected && customStopName.trim().length < 2) {
      setCustomStopError('Please enter your pickup stop name (e.g. Gami Adda).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onConfirmSeat({
        rideId: ride.id,
        pickupStop: resolvedStopName,
        pickupCoords: isOtherSelected
          ? customPinCoords
          : resolveLocationCoords(resolvedStopName, ride.start_coords),
        seatsBooked: effectiveSeats,
        paymentMethod,
        paymentChannel: paymentMethod === 'online' ? paymentChannel : undefined,
        paymentReference: paymentMethod === 'online' ? paymentReference.trim() || undefined : undefined,
        passengerName: passengerName.trim(),
      });
      if (!result) return;

      setBookingSuccess({
        booking: result.booking,
        stop: resolvedStopName,
        seats: effectiveSeats,
        fare: totalFare,
        driverPhone: result.driverPhone,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#06101F]/70 backdrop-blur-xs p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ride-details-title"
      >
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
        >
          <div className="sm:hidden pt-2.5 pb-1 bg-[#06101F] flex justify-center shrink-0">
            <div className="w-10 h-1 rounded-full bg-white/30" />
          </div>

          {/* Saturated Header */}
          <div className="px-5 py-4 bg-[#06101F] text-white flex items-center justify-between gap-4 shrink-0">
            <div>
              <h2 id="ride-details-title" className="font-display text-lg font-bold">
                Route &amp; Seat Booking
              </h2>
              <p className="text-xs text-emerald-200/85 mt-0.5">
                {ride.ride_type === 'inter_city' ? 'City-to-City Express' : 'Within City Commute'} ·{' '}
                {ride.ride_date}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ride details"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
            {bookingSuccess ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-2 space-y-4"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 flex items-center justify-center mb-3">
                    <CheckCircle2 className="w-8 h-8 text-[#059669]" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#06101F]">
                    Seat Confirmed!
                  </h3>
                  <p className="text-sm text-slate-700 mt-1">
                    {bookingSuccess.seats} seat(s) reserved for{' '}
                    <strong className="text-[#06101F]">{passengerName}</strong> from{' '}
                    <span className="font-bold text-[#059669]">{bookingSuccess.stop}</span>
                  </p>
                </div>

                <div className="bg-[#EEF4F1] border border-emerald-200 rounded-2xl p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Driver</span>
                    <span className="font-bold text-[#06101F]">{driver.full_name}</span>
                  </div>
                  {bookingSuccess.driverPhone && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Driver Mobile (Unlocked)</span>
                      <a
                        href={`tel:${bookingSuccess.driverPhone.replace(/\s+/g, '')}`}
                        className="font-mono font-bold text-[#059669] hover:underline inline-flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{bookingSuccess.driverPhone}</span>
                      </a>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Vehicle</span>
                    <span className="font-semibold text-[#06101F]">
                      {driver.car_model} · {driver.car_color}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Number Plate</span>
                    <span className="font-mono font-bold text-[#06101F]">
                      {driver.plate_number}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Payment</span>
                    <span className="font-bold text-[#06101F] uppercase text-xs">
                      {paymentMethod === 'online'
                        ? `Online (${paymentChannel})`
                        : paymentMethod === 'wallet'
                        ? 'RouteMate Wallet'
                        : 'Cash to Driver'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-emerald-200">
                    <span className="text-slate-600">Total Fare</span>
                    <span className="font-mono font-bold text-[#047857]">
                      PKR {bookingSuccess.fare.toLocaleString()}
                    </span>
                  </div>
                </div>

                {bookingSuccess.booking?.ride_pin && (
                  <div className="bg-[#06101F] text-white rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-emerald-300">
                        4-Digit Ride-Start Security PIN
                      </p>
                      <p className="text-[11px] text-slate-300">
                        Share with {driver.full_name} at pickup to verify your ride start
                      </p>
                    </div>
                    <span className="font-mono text-2xl font-extrabold tracking-widest text-emerald-300 bg-white/10 px-3.5 py-1.5 rounded-xl">
                      {bookingSuccess.booking.ride_pin}
                    </span>
                  </div>
                )}

                {bookingSuccess.booking?.live_share_token && (
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?track=${encodeURIComponent(
                        bookingSuccess.booking!.live_share_token!
                      )}`;
                      navigator.clipboard?.writeText(url).catch(() => {});
                      setCopiedShareLink(true);
                      setTimeout(() => setCopiedShareLink(false), 2400);
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold cursor-pointer"
                  >
                    {copiedShareLink
                      ? 'Live Safety Tracking Link Copied!'
                      : 'Copy Live Ride Share Link for Family'}
                  </button>
                )}

                <div className="bg-emerald-100/80 border border-emerald-300 rounded-2xl p-4 text-xs text-emerald-950 leading-relaxed">
                  <strong>SMS &amp; Driver Profile Alert Sent:</strong> {driver.full_name} received
                  an SMS confirmation and sees your booking in their Driver Profile &ldquo;Confirmed
                  Seats&rdquo; hub. Live In-App Chat is active!
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {bookingSuccess.booking && onOpenChat ? (
                    <button
                      type="button"
                      onClick={() => {
                        const b = bookingSuccess.booking!;
                        onClose();
                        onOpenChat(b);
                      }}
                      className="min-h-[48px] rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-600/25"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Open In-App Chat</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[48px] rounded-xl border-2 border-slate-200 text-sm font-bold text-[#06101F] hover:bg-slate-50 cursor-pointer"
                    >
                      Back to Search
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoToMyRides();
                    }}
                    className="min-h-[48px] rounded-xl bg-[#06101F] hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
                  >
                    View My Rides
                  </button>
                </div>
              </motion.div>
            ) : (
              <>
                {/* Driver Summary */}
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div className="flex items-center gap-3 min-w-0">
                    <DriverAvatar
                      name={driver.full_name}
                      avatarUrl={driver.avatar_url}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display text-base font-bold text-[#06101F] truncate">
                          {driver.full_name}
                        </h3>
                        {driver.is_verified && (
                          <BadgeCheck className="w-4 h-4 text-[#059669] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-bold text-[#06101F] tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {driver.rating.toFixed(1)}
                        </span>
                        <span>({driver.total_ratings} trips)</span>
                        {driver.org_badge && (
                          <>
                            <span>·</span>
                            <span className="text-[#059669] font-bold">{driver.org_badge}</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-slate-700 mt-1 flex flex-wrap items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                        <span className="font-bold text-[#06101F]">{driver.car_model}</span>
                        <span>·</span>
                        <span>{driver.car_color}</span>
                        <span>·</span>
                        <span className="font-mono font-bold text-[#06101F]">
                          {driver.plate_number}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-lg font-bold text-[#059669] tabular-nums">
                      PKR {ride.fare_per_seat.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500">per seat</div>
                  </div>
                </div>

                {/* Ride Meta */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#059669]" />
                    {ride.ride_date} at{' '}
                    <strong className="font-mono text-[#06101F]">{ride.departure_time}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#059669] tabular-nums">
                    <Users className="w-4 h-4" />
                    {isFull
                      ? 'Car Full (0 seats left)'
                      : `${ride.available_seats}/${ride.total_seats} Seats Left`}
                  </span>
                  {ride.is_recurring && (
                    <span className="inline-flex items-center gap-1.5 text-[#06101F] font-semibold">
                      <Repeat className="w-3.5 h-3.5 text-[#059669]" />
                      Mon–Fri
                    </span>
                  )}
                </div>

                {ride.notes && (
                  <p className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 leading-relaxed">
                    {ride.notes}
                  </p>
                )}

                {/* Interactive Route Map */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#06101F]">
                      Route &amp; Pickup Map Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRouteMap((v) => !v)}
                      className="text-xs font-bold text-[#059669] hover:underline cursor-pointer"
                    >
                      {showRouteMap ? 'Hide Map' : 'Show Map'}
                    </button>
                  </div>
                  {showRouteMap && (
                    <RouteMapWidget
                      origin={ride.start_coords ?? resolveLocationCoords(ride.start_location)}
                      originLabel={ride.start_location}
                      destination={ride.dest_coords ?? resolveLocationCoords(ride.destination)}
                      destinationLabel={ride.destination}
                      waypoints={ride.waypoints}
                      customPin={
                        isOtherSelected
                          ? customPinCoords
                          : resolveLocationCoords(resolvedStopName, ride.start_coords)
                      }
                      customPinLabel={`Pickup: ${resolvedStopName}`}
                      liveDriverLocation={ride.live_driver_location}
                      heightClass="h-[190px]"
                      quotaExceeded={quotaExceeded}
                      selectableHint={
                        isOtherSelected
                          ? 'Tap anywhere on the map to pin your exact custom pickup point'
                          : undefined
                      }
                      onMapClickSelect={(pt) => {
                        if (isOtherSelected) {
                          setCustomPinCoords(pt);
                          if (!customStopName.trim()) {
                            setCustomStopName(`Map Pin (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`);
                          }
                        }
                      }}
                    />
                  )}
                </div>

                {/* Passenger Name Prompt */}
                {!isFull && !isOwnRide && !alreadyBookedStop && (
                  <div>
                    <label
                      htmlFor="booking-passenger-name"
                      className="block text-xs font-bold text-[#06101F] mb-1.5"
                    >
                      Passenger Name (Shown to Driver) *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="booking-passenger-name"
                        type="text"
                        placeholder="Enter your full name"
                        value={passengerName}
                        onChange={(e) => {
                          setPassengerName(e.target.value);
                          setNameError('');
                        }}
                        className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border-2 border-slate-200 focus:border-[#059669] text-base sm:text-sm font-semibold text-[#06101F] focus:outline-none"
                      />
                    </div>
                    {nameError && (
                      <p className="text-xs text-red-700 font-semibold mt-1">{nameError}</p>
                    )}
                  </div>
                )}

                {/* Pickup Stops + Custom Other Option */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="font-display text-sm font-bold text-[#06101F]">
                      Select Your Pickup Stop
                    </h4>
                    <span className="text-xs text-slate-500">Listed stops or Other</span>
                  </div>

                  <div className="space-y-2">
                    {pickupOptions.map((stop, idx) => {
                      const isSelected = activeChoice === stop.name;
                      return (
                        <button
                          key={`${stop.name}-${idx}`}
                          type="button"
                          disabled={isFull || Boolean(alreadyBookedStop)}
                          onClick={() => {
                            setSelectedStop(stop.name);
                            setCustomStopError('');
                          }}
                          className={`w-full min-h-[52px] p-3 rounded-xl border-2 text-left flex items-center gap-3 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#059669] bg-emerald-50'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-[#059669] bg-[#059669]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#06101F] truncate">
                              {stop.name}
                            </p>
                            <p className="text-xs text-slate-600">{stop.kind}</p>
                          </div>

                          <span className="font-mono text-xs font-bold text-[#06101F] tabular-nums shrink-0">
                            {stop.eta}
                          </span>
                        </button>
                      );
                    })}

                    {/* Other Custom Stop */}
                    <div
                      className={`rounded-xl border-2 transition-all ${
                        isOtherSelected
                          ? 'border-[#059669] bg-emerald-50'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isFull || Boolean(alreadyBookedStop)}
                        onClick={() => {
                          setSelectedStop(OTHER_STOP_VALUE);
                          setCustomStopError('');
                        }}
                        className="w-full min-h-[52px] p-3 text-left flex items-center gap-3 cursor-pointer"
                      >
                        <div
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isOtherSelected
                              ? 'border-[#059669] bg-[#059669]'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isOtherSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[#06101F]">
                            Other (Custom Pickup Stop)
                          </p>
                          <p className="text-xs text-slate-600">
                            Not on the list? Enter your stop (e.g. Gami Adda, Havelian)
                          </p>
                        </div>
                        <Navigation className="w-4 h-4 text-[#059669] shrink-0" />
                      </button>

                      {isOtherSelected && !alreadyBookedStop && !isFull && (
                        <div className="px-3 pb-3 pt-1">
                          <input
                            type="text"
                            placeholder="Enter your pickup stop (e.g. Gami Adda)"
                            value={customStopName}
                            onChange={(e) => {
                              setCustomStopName(e.target.value);
                              setCustomStopError('');
                            }}
                            autoFocus
                            className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-slate-300 focus:border-[#059669] text-base sm:text-sm text-[#06101F] focus:outline-none"
                          />
                          {customStopError && (
                            <p className="text-xs text-red-700 font-semibold mt-1.5">
                              {customStopError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="w-full min-h-[50px] p-3 rounded-xl border border-slate-200 bg-slate-100 flex items-center gap-3">
                      <MapPin className="w-4 h-4 text-[#06101F] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#06101F] truncate">
                          {ride.destination}
                        </p>
                        <p className="text-xs text-slate-600">Final Destination</p>
                      </div>
                      <span className="text-xs font-bold text-slate-600 shrink-0">Drop-off</span>
                    </div>
                  </div>
                </div>

                {/* Seat Count */}
                {!isFull && !isOwnRide && !alreadyBookedStop && ride.available_seats > 1 && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-sm font-bold text-[#06101F]">Seats to Book</span>
                    <div className="flex items-center gap-2">
                      {Array.from({ length: ride.available_seats }, (_, i) => i + 1).map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setSeatsCount(num)}
                          className={`min-h-[44px] min-w-[44px] rounded-xl font-mono text-sm font-bold border-2 transition-colors cursor-pointer ${
                            effectiveSeats === num
                              ? 'bg-[#06101F] text-white border-[#06101F]'
                              : 'bg-white text-[#06101F] border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3 Payment Options: Online, Cash, RouteMate Wallet */}
                {!isFull && !isOwnRide && !alreadyBookedStop && (
                  <div className="space-y-3 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#06101F]">Select Payment Option (3 Choices)</span>
                      <span className="font-mono font-bold text-[#059669]">
                        Wallet: PKR {currentUser.wallet_balance_pkr.toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('online')}
                        className={`min-h-[58px] p-2 rounded-xl border-2 text-center flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                          paymentMethod === 'online'
                            ? 'border-[#059669] bg-emerald-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-[#06101F] hover:border-slate-300'
                        }`}
                      >
                        <CreditCard className="w-4 h-4" />
                        <span className="text-xs font-bold">Online</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cash')}
                        className={`min-h-[58px] p-2 rounded-xl border-2 text-center flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                          paymentMethod === 'cash'
                            ? 'border-[#06101F] bg-[#06101F] text-white shadow-sm'
                            : 'border-slate-200 bg-white text-[#06101F] hover:border-slate-300'
                        }`}
                      >
                        <Banknote className="w-4 h-4" />
                        <span className="text-xs font-bold">Cash</span>
                      </button>

                      <button
                        type="button"
                        disabled={currentUser.wallet_balance_pkr < totalFare}
                        onClick={() => setPaymentMethod('wallet')}
                        className={`min-h-[58px] p-2 rounded-xl border-2 text-center flex flex-col items-center justify-center gap-1 transition-all ${
                          currentUser.wallet_balance_pkr < totalFare
                            ? 'border-slate-100 bg-slate-100 text-slate-400 cursor-not-allowed'
                            : paymentMethod === 'wallet'
                            ? 'border-[#059669] bg-emerald-600 text-white shadow-sm cursor-pointer'
                            : 'border-slate-200 bg-white text-[#06101F] hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        <Wallet className="w-4 h-4" />
                        <span className="text-[11px] font-bold leading-tight">
                          RouteMate Wallet
                        </span>
                      </button>
                    </div>

                    {paymentMethod === 'online' && (
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                        <p className="text-xs font-bold text-emerald-950">
                          Choose Online Channel (JazzCash / Easypaisa / Bank Raast)
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'jazzcash', label: 'JazzCash' },
                              { id: 'easypaisa', label: 'Easypaisa' },
                              { id: 'bank_raast', label: 'Bank / Raast' },
                            ] as { id: OnlinePaymentChannel; label: string }[]
                          ).map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setPaymentChannel(ch.id)}
                              className={`min-h-[38px] px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                paymentChannel === ch.id
                                  ? 'bg-[#06101F] text-white border-[#06101F]'
                                  : 'bg-white text-[#06101F] border-emerald-200'
                              }`}
                            >
                              {ch.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          placeholder="Optional TID / Reference # (or share in chat)"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-emerald-300 focus:border-[#059669] text-base sm:text-xs font-mono text-[#06101F] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

                {alreadyBookedStop && (
                  <div className="bg-emerald-100 border border-emerald-300 rounded-xl px-4 py-3 text-xs text-emerald-950 font-semibold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-[#059669]" />
                    <span>
                      You already booked this ride (Pickup: {alreadyBookedStop}). Open Chats or My
                      Rides to message the driver.
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sticky Footer */}
          {!bookingSuccess && (
            <div className="px-5 py-4 border-t border-slate-200 bg-white shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {alreadyBookedStop ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToMyRides();
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-[#06101F] hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
                >
                  Open in My Rides / Chats
                </button>
              ) : isOwnRide ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[48px] rounded-xl bg-slate-200 text-[#06101F] text-sm font-bold cursor-pointer"
                >
                  This is your posted ride
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isFull || submitting}
                  onClick={handleBook}
                  className={`w-full min-h-[50px] px-5 rounded-xl text-sm font-bold flex items-center justify-between transition-all shadow-md ${
                    isFull
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                      : 'bg-[#059669] hover:bg-[#047857] active:scale-[0.99] text-white cursor-pointer shadow-emerald-600/25'
                  }`}
                >
                  <span className="truncate">
                    {isFull
                      ? 'Car Full'
                      : submitting
                      ? 'Confirming Seat & Dispatching SMS...'
                      : `Confirm Seat · ${resolvedStopName}`}
                  </span>
                  {!isFull && (
                    <span className="font-mono font-bold tabular-nums shrink-0 ml-2">
                      PKR {totalFare.toLocaleString()}
                    </span>
                  )}
                </button>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
