import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck,
  Bell,
  Camera,
  Car,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  FileText,
  KeyRound,
  LogOut,
  MapPin,
  MessageSquare,
  MessageSquareWarning,
  Navigation,
  Phone,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { resolveLocationCoords } from '../data/mockData';
import { apiFetch } from '../lib/api';

function formatNotificationTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diffMin = Math.round((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  if (diffMin < 24 * 60) return `${Math.round(diffMin / 60)} h ago`;
  return date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
}
import { DriverAvatar } from './BrandMark';
import { FaceCaptureModal } from './FaceCaptureModal';
import { PrivateDocumentPreviewModal } from './PrivateDocumentPreviewModal';
import { RouteMapWidget } from './RouteMapWidget';
import { SafetyShieldModal } from './SafetyShieldModal';
import { TermsModal } from './TermsModal';
import {
  AppNotification,
  Booking,
  Complaint,
  DriverDocKind,
  PublicDriverProfile,
  Ride,
  TripStage,
  UserProfile,
} from '../types/routemate';

const STAGE_LABEL: Record<TripStage, string> = {
  scheduled: 'Scheduled',
  driver_on_way: 'Driver on Way',
  driver_arrived: 'Driver Arrived',
  in_progress: 'Trip In Progress',
  completed: 'Completed',
};

const NEXT_STAGE_MAP: Partial<Record<TripStage, { next: TripStage; cta: string }>> = {
  scheduled: { next: 'driver_on_way', cta: "Start Heading to Pickup (On the Way)" },
  driver_on_way: { next: 'driver_arrived', cta: 'Mark Arrived at Pickup Stop' },
  driver_arrived: { next: 'in_progress', cta: 'Start Trip Now' },
  in_progress: { next: 'completed', cta: 'Complete Trip' },
};

interface MyRidesViewProps {
  currentUser: UserProfile;
  rides: Ride[];
  bookings: Booking[];
  driverBookings: Booking[];
  usersById: Record<string, PublicDriverProfile>;
  quotaExceeded?: boolean;
  onCancelBooking: (bookingId: string) => void;
  onSubmitRating: (bookingId: string, driverId: string, stars: number, comment: string) => void;
  onOpenOfferRide: () => void;
  onOpenComplaint: (ride?: Ride, driver?: PublicDriverProfile) => void;
  onOpenChat: (booking: Booking) => void;
  onRideUpdated?: (ride: Ride) => void;
  onBookingUpdated?: (booking: Booking) => void;
  onUserUpdated?: (user: UserProfile) => void;
}

export function MyRidesView({
  currentUser,
  rides,
  bookings,
  driverBookings,
  usersById,
  quotaExceeded = false,
  onCancelBooking,
  onSubmitRating,
  onOpenOfferRide,
  onOpenComplaint,
  onOpenChat,
  onRideUpdated,
  onBookingUpdated,
  onUserUpdated,
}: MyRidesViewProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [shieldTarget, setShieldTarget] = useState<{
    booking: Booking;
    ride: Ride;
    driver?: PublicDriverProfile;
  } | null>(null);
  const [expandedMaps, setExpandedMaps] = useState<Record<string, boolean>>({});
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [tripFeedback, setTripFeedback] = useState<{ id: string; text: string; ok: boolean } | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const [ratingTarget, setRatingTarget] = useState<{
    booking: Booking;
    ride: Ride;
    driver: PublicDriverProfile;
  } | null>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const myBookings = bookings.filter(
    (b) => b.passenger_id === currentUser.id && b.status === 'confirmed'
  );
  const myOfferedRides = rides.filter((r) => r.driver_id === currentUser.id);

  const activeBookings = myBookings.filter((b) => {
    const ride = rides.find((r) => r.id === b.ride_id);
    return ride && ride.status !== 'completed';
  });

  const historyBookings = myBookings.filter((b) => {
    const ride = rides.find((r) => r.id === b.ride_id);
    return ride && ride.status === 'completed';
  });

  const activeOffered = myOfferedRides.filter((r) => r.status !== 'completed');
  const historyOffered = myOfferedRides.filter((r) => r.status === 'completed');

  const toggleMap = (key: string) => {
    setExpandedMaps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAdvanceRideStage = async (ride: Ride, nextStage: TripStage) => {
    setBusyId(ride.id);
    setTripFeedback(null);
    try {
      const resp = await apiFetch(`/api/rides/${ride.id}/stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: nextStage }),
      });
      const data = (await resp.json()) as { ride?: Ride; error?: string };
      if (!resp.ok || !data.ride) {
        setTripFeedback({
          id: ride.id,
          text: data.error ?? 'Could not update trip stage.',
          ok: false,
        });
        return;
      }
      onRideUpdated?.(data.ride);
      setTripFeedback({
        id: ride.id,
        text: `Trip updated to "${STAGE_LABEL[nextStage]}". Passengers notified.`,
        ok: true,
      });
    } catch {
      setTripFeedback({ id: ride.id, text: 'Network error updating stage.', ok: false });
    } finally {
      setBusyId(null);
    }
  };

  const handleShareRideGps = (ride: Ride) => {
    const pushLoc = async (lat: number, lng: number) => {
      try {
        const resp = await apiFetch(`/api/rides/${ride.id}/location`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { location: Ride['live_driver_location'] };
          onRideUpdated?.({ ...ride, live_driver_location: data.location });
          setTripFeedback({
            id: ride.id,
            text: 'Live driver GPS pin broadcasted to passengers & share links.',
            ok: true,
          });
        }
      } catch {
        // Ignore transient GPS error
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void pushLoc(pos.coords.latitude, pos.coords.longitude),
        () => {
          const origin = ride.start_coords ?? resolveLocationCoords(ride.start_location);
          const dest = ride.dest_coords ?? resolveLocationCoords(ride.destination);
          void pushLoc((origin.lat + dest.lat) / 2, (origin.lng + dest.lng) / 2);
        },
        { timeout: 4000 }
      );
    }
  };

  const handleVerifyPassengerPin = async (bookingId: string, rideId: string) => {
    const pin = (pinInputs[bookingId] ?? '').trim();
    if (pin.length !== 4) {
      setTripFeedback({ id: rideId, text: 'Enter the 4-digit passenger PIN first.', ok: false });
      return;
    }
    setBusyId(bookingId);
    setTripFeedback(null);
    try {
      const resp = await apiFetch(`/api/bookings/${bookingId}/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = (await resp.json()) as { booking?: Booking; error?: string };
      if (!resp.ok || !data.booking) {
        setTripFeedback({ id: rideId, text: data.error ?? 'Incorrect PIN.', ok: false });
        return;
      }
      onBookingUpdated?.(data.booking);
      setTripFeedback({ id: rideId, text: 'Passenger pickup PIN verified!', ok: true });
    } catch {
      setTripFeedback({ id: rideId, text: 'Network error verifying PIN.', ok: false });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220]">My Rides</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track confirmed seats, revealed phone numbers, in-app chat, and SOS safety tools
          </p>
        </div>

        <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl w-full sm:w-64">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              tab === 'active'
                ? 'bg-white text-[#0B1220] shadow-xs'
                : 'text-slate-600 hover:text-[#0B1220]'
            }`}
          >
            Active ({activeBookings.length + activeOffered.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white text-[#0B1220] shadow-xs'
                : 'text-slate-600 hover:text-[#0B1220]'
            }`}
          >
            History ({historyBookings.length + historyOffered.length})
          </button>
        </div>
      </div>

      {tab === 'active' ? (
        <div className="space-y-6">
          {activeBookings.length === 0 && activeOffered.length === 0 ? (
            <div className="bg-white border border-slate-200/80 rounded-3xl p-8 text-center space-y-3">
              <p className="font-display text-base font-bold text-[#0B1220]">
                No active rides yet
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Search for a route on Home to reserve a verified seat, or offer empty seats in your
                verified vehicle.
              </p>
              <button
                type="button"
                onClick={onOpenOfferRide}
                className="min-h-[44px] px-5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer"
              >
                + Offer a Ride
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Passenger Active Confirmed Bookings */}
              {activeBookings.map((booking) => {
                const ride = rides.find((r) => r.id === booking.ride_id);
                if (!ride) return null;
                const driver = usersById[ride.driver_id];
                if (!driver) return null;

                return (
                  <motion.div
                    key={booking.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <DriverAvatar name={driver.full_name} avatarUrl={driver.avatar_url} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="font-display text-base font-bold text-[#0B1220] truncate">
                              {driver.full_name}
                            </h3>
                            {driver.is_verified && (
                              <BadgeCheck className="w-4 h-4 text-[#059669] shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">
                            {driver.car_model} · {driver.car_color} ·{' '}
                            <span className="font-mono font-semibold text-[#0B1220]">
                              {driver.plate_number}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono text-sm font-bold text-[#0B1220] tabular-nums">
                          {ride.departure_time}
                        </span>
                        <p className="font-mono text-xs font-bold text-[#059669] tabular-nums">
                          PKR{' '}
                          {(
                            booking.total_fare_pkr || ride.fare_per_seat * booking.seats_booked
                          ).toLocaleString()}
                        </p>
                        <p className="text-[11px] font-bold text-slate-600">
                          {booking.payment_method === 'wallet'
                            ? booking.payment_status === 'paid'
                              ? 'Paid via Wallet'
                              : 'RouteMate Wallet'
                            : booking.payment_method === 'online'
                            ? `Online (${booking.payment_channel?.toUpperCase() || 'Transfer'})`
                            : 'Cash to Driver'}
                        </p>
                      </div>
                    </div>

                    <div className="text-sm space-y-2 border-t border-slate-100 pt-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#0B1220]">
                          {ride.start_location} → {ride.destination}
                        </p>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200">
                          {STAGE_LABEL[ride.trip_stage ?? 'scheduled']}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Pickup Stop: <strong className="text-[#0B1220]">{booking.pickup_stop}</strong>{' '}
                        · {booking.seats_booked} seat(s) confirmed
                      </p>

                      {booking.ride_pin && (
                        <div className="rounded-xl bg-[#06101F] text-white px-3.5 py-2 flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-300" />
                            <span>
                              {booking.pin_verified_at
                                ? 'Pickup PIN Verified by Driver'
                                : 'Give PIN to Driver at Pickup'}
                            </span>
                          </div>
                          <span className="font-mono text-base font-extrabold tracking-widest text-emerald-300">
                            {booking.ride_pin}
                          </span>
                        </div>
                      )}

                      {booking.driver_phone && (
                        <p className="text-xs text-[#059669] font-medium flex items-center gap-1.5 pt-0.5">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>Driver Mobile:</span>
                          <a
                            href={`tel:${booking.driver_phone.replace(/\s+/g, '')}`}
                            className="font-mono font-bold underline"
                          >
                            {booking.driver_phone}
                          </a>
                        </p>
                      )}
                    </div>

                    {expandedMaps[booking.id] && (
                      <RouteMapWidget
                        origin={ride.start_coords ?? resolveLocationCoords(ride.start_location)}
                        originLabel={ride.start_location}
                        destination={ride.dest_coords ?? resolveLocationCoords(ride.destination)}
                        destinationLabel={ride.destination}
                        waypoints={ride.waypoints}
                        customPin={booking.pickup_coords ?? resolveLocationCoords(booking.pickup_stop)}
                        customPinLabel={`My Pickup: ${booking.pickup_stop}`}
                        liveDriverLocation={ride.live_driver_location}
                        heightClass="h-[195px]"
                        quotaExceeded={quotaExceeded}
                      />
                    )}

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenChat(booking)}
                        className="min-h-[44px] px-2.5 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <MessageSquare className="w-4 h-4 text-[#10B981] shrink-0" />
                        <span className="whitespace-nowrap">Chat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleMap(booking.id)}
                        className="min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0B1220] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <MapPin className="w-4 h-4 text-[#059669] shrink-0" />
                        <span className="whitespace-nowrap">
                          {expandedMaps[booking.id] ? 'Hide Map' : 'Live Map'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShieldTarget({ booking, ride, driver })}
                        className="min-h-[44px] px-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span className="whitespace-nowrap">Safety SOS</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => onOpenComplaint(ride, driver)}
                        className="min-h-[40px] px-2 text-xs font-semibold text-amber-800 hover:text-amber-900 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquareWarning className="w-3.5 h-3.5" />
                        <span>Add Complaint</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelBooking(booking.id)}
                        className="min-h-[40px] px-2 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        Cancel Seat Booking
                      </button>
                    </div>
                  </motion.div>
                );
              })}

              {/* Driver Offered Rides with Confirmed Passengers & In-App Chat */}
              {activeOffered.map((ride) => {
                const confirmedPassengers = driverBookings.filter(
                  (db) => db.ride_id === ride.id && db.status === 'confirmed'
                );
                return (
                  <motion.div
                    key={ride.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#059669]">
                        Your Driver Trip ·{' '}
                        {ride.ride_type === 'inter_city' ? 'City-to-City' : 'Within City'}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#0B1220] tabular-nums">
                        {ride.departure_time}
                      </span>
                    </div>

                    <div>
                      <p className="font-display text-base font-bold text-[#0B1220]">
                        {ride.start_location} → {ride.destination}
                      </p>
                      <div className="flex items-center justify-between text-xs text-slate-600 mt-1.5">
                        <span className="font-mono font-semibold text-[#0B1220]">
                          {ride.status === 'full'
                            ? 'Car Full (0 seats left)'
                            : `${ride.available_seats}/${ride.total_seats} Seats Left`}
                        </span>
                        <span className="font-mono font-bold text-[#059669]">
                          PKR {ride.fare_per_seat.toLocaleString()} / seat
                        </span>
                      </div>
                    </div>

                    {/* Driver Live Trip Stage + GPS Sharing Controls */}
                    {(() => {
                      const currentStage: TripStage = ride.trip_stage ?? 'scheduled';
                      const nextAction = NEXT_STAGE_MAP[currentStage];
                      return (
                        <div className="rounded-2xl bg-[#06101F] text-white p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                              <Navigation className="w-3.5 h-3.5" />
                              <span>Stage: {STAGE_LABEL[currentStage]}</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleMap(ride.id)}
                                className="text-[11px] font-bold bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-lg cursor-pointer"
                              >
                                {expandedMaps[ride.id] ? 'Hide Map' : 'Map'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareRideGps(ride)}
                                className="text-[11px] font-bold bg-emerald-600/80 hover:bg-emerald-600 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Crosshair className="w-3 h-3" />
                                <span>Update GPS</span>
                              </button>
                            </div>
                          </div>

                          {nextAction && (
                            <button
                              type="button"
                              disabled={busyId === ride.id}
                              onClick={() => void handleAdvanceRideStage(ride, nextAction.next)}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {busyId === ride.id ? 'Updating...' : nextAction.cta}
                            </button>
                          )}

                          {tripFeedback && tripFeedback.id === ride.id && (
                            <p
                              className={`text-[11px] font-semibold ${
                                tripFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {tripFeedback.text}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {expandedMaps[ride.id] && (
                      <RouteMapWidget
                        origin={ride.start_coords ?? resolveLocationCoords(ride.start_location)}
                        originLabel={ride.start_location}
                        destination={ride.dest_coords ?? resolveLocationCoords(ride.destination)}
                        destinationLabel={ride.destination}
                        waypoints={ride.waypoints}
                        liveDriverLocation={ride.live_driver_location}
                        heightClass="h-[195px]"
                        quotaExceeded={quotaExceeded}
                      />
                    )}

                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <p className="text-xs font-bold text-[#0B1220]">
                        Confirmed Seats ({confirmedPassengers.length})
                      </p>
                      {confirmedPassengers.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No seats booked yet. When a passenger confirms, you will receive an SMS
                          alert and can chat directly here.
                        </p>
                      ) : (
                        confirmedPassengers.map((pb) => (
                          <div
                            key={pb.id}
                            className="p-3.5 rounded-2xl bg-[#F6F8FB] border border-slate-200/70 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <DriverAvatar
                                  name={pb.passenger_name ?? 'Passenger'}
                                  avatarUrl={pb.passenger_avatar}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#0B1220] truncate">
                                    {pb.passenger_name ?? 'Confirmed Passenger'}
                                  </p>
                                  <p className="text-xs text-slate-600 truncate">
                                    Stop: <strong>{pb.pickup_stop}</strong> · {pb.seats_booked} seat(s)
                                  </p>
                                  {pb.passenger_phone && (
                                    <a
                                      href={`tel:${pb.passenger_phone.replace(/\s+/g, '')}`}
                                      className="text-xs font-mono font-bold text-[#059669] hover:underline inline-flex items-center gap-1 mt-0.5"
                                    >
                                      <Phone className="w-3 h-3" />
                                      <span>{pb.passenger_phone}</span>
                                    </a>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onOpenChat(pb)}
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              >
                                <MessageSquare className="w-3.5 h-3.5 text-[#10B981]" />
                                <span>Chat</span>
                              </button>
                            </div>

                            {pb.pin_verified_at ? (
                              <p className="text-[11px] font-bold text-[#059669] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Pickup PIN Verified</span>
                              </p>
                            ) : (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  maxLength={4}
                                  placeholder="Passenger 4-digit PIN"
                                  value={pinInputs[pb.id] ?? ''}
                                  onChange={(e) =>
                                    setPinInputs((prev) => ({
                                      ...prev,
                                      [pb.id]: e.target.value.replace(/\D/g, ''),
                                    }))
                                  }
                                  className="w-40 h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold"
                                />
                                <button
                                  type="button"
                                  disabled={busyId === pb.id}
                                  onClick={() => void handleVerifyPassengerPin(pb.id, ride.id)}
                                  className="h-9 px-3 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Verify PIN
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {historyBookings.map((booking) => {
            const ride = rides.find((r) => r.id === booking.ride_id);
            if (!ride) return null;
            const driver = usersById[ride.driver_id];
            if (!driver) return null;

            return (
              <div
                key={booking.id}
                className="bg-white border border-slate-200/80 rounded-3xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <DriverAvatar name={driver.full_name} avatarUrl={driver.avatar_url} />
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-[#0B1220] truncate">
                        {driver.full_name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {ride.ride_date} · {driver.car_model} · {driver.car_color} (
                        {driver.plate_number})
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#0B1220] shrink-0">
                    PKR {ride.fare_per_seat.toLocaleString()}
                  </span>
                </div>

                <p className="text-sm font-medium text-[#0B1220]">
                  {ride.start_location} → {ride.destination}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                  {booking.rating_submitted ? (
                    <div className="flex-1 flex items-center gap-1.5 text-xs text-[#059669] font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Rated {booking.rating_submitted}/5 Stars</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRatingStars(5);
                        setRatingComment('');
                        setRatingTarget({ booking, ride, driver });
                      }}
                      className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#0B1220] text-[#0B1220] hover:bg-[#0B1220] hover:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Star className="w-4 h-4" />
                      <span>Rate Driver</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenComplaint(ride, driver)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquareWarning className="w-4 h-4" />
                    <span>Add Complaint</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upgraded Live Trip Safety Shield Modal */}
      {shieldTarget && (
        <SafetyShieldModal
          booking={shieldTarget.booking}
          ride={shieldTarget.ride}
          driver={shieldTarget.driver}
          currentUser={currentUser}
          onUserUpdated={(updated) => onUserUpdated?.(updated)}
          onClose={() => setShieldTarget(null)}
        />
      )}

      {/* Star Rating Modal */}
      <AnimatePresence>
        {ratingTarget && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1220]/60 backdrop-blur-xs p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 32 }}
              className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 space-y-5 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-[#0B1220]">
                  Rate {ratingTarget.driver.full_name}
                </h3>
                <button
                  type="button"
                  onClick={() => setRatingTarget(null)}
                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 py-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingStars(star)}
                    className="min-h-[48px] min-w-[48px] rounded-xl hover:bg-amber-50 flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-8 h-8 ${
                        star <= ratingStars
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                placeholder="How was punctuality, driving, and comfort?"
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
              />

              <button
                type="button"
                onClick={() => {
                  onSubmitRating(
                    ratingTarget.booking.id,
                    ratingTarget.driver.id,
                    ratingStars,
                    ratingComment.trim()
                  );
                  setRatingTarget(null);
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer"
              >
                Submit Rating
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
}

export function NotificationsView({
  notifications,
  onMarkAllRead,
  onMarkRead,
}: NotificationsViewProps) {
  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220]">Notifications</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            SMS booking alerts, Car Full updates, and safety ticket confirmations
          </p>
        </div>
        {notifications.some((n) => !n.is_read) && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1220] cursor-pointer whitespace-nowrap"
          >
            Mark All Read
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-3xl divide-y divide-slate-100 overflow-hidden">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            You have no notifications yet.
          </div>
        ) : (
          notifications.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onMarkRead(item.id)}
              className={`w-full p-4 sm:p-5 text-left flex items-start gap-3.5 transition-colors cursor-pointer ${
                item.is_read
                  ? 'bg-white hover:bg-slate-50/70'
                  : 'bg-emerald-50/40 hover:bg-emerald-50/70'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  item.type === 'car_full'
                    ? 'bg-amber-100 text-amber-800'
                    : item.type === 'booking_confirmed' || item.type === 'sms_booking_alert'
                    ? 'bg-emerald-100 text-[#059669]'
                    : item.type === 'complaint_received'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-100 text-[#0B1220]'
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-sm font-bold text-[#0B1220] truncate">
                    {item.title}
                  </p>
                  <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                    {formatNotificationTime(item.created_at)}
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">{item.message}</p>
                {(item.sms_preview || item.whatsapp_preview) && (
                  <p className="mt-2 text-xs font-mono text-emerald-900 bg-white border border-emerald-200/80 rounded-xl px-3 py-2">
                    {item.sms_preview || item.whatsapp_preview}
                  </p>
                )}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

interface ProfileViewProps {
  user: UserProfile;
  rides: Ride[];
  driverBookings: Booking[];
  complaints: Complaint[];
  onUpdateProfile: (updated: Partial<UserProfile>) => Promise<void>;
  onUserReplaced: (user: UserProfile) => void;
  onSignOut: () => void;
  onOpenComplaint: () => void;
  onOpenChat: (booking: Booking) => void;
}

export function ProfileView({
  user,
  rides,
  driverBookings,
  complaints,
  onUpdateProfile,
  onUserReplaced,
  onSignOut,
  onOpenComplaint,
  onOpenChat,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.full_name);
  const [orgBadge, setOrgBadge] = useState(user.org_badge ?? '');
  const [emergencyContactName, setEmergencyContactName] = useState(
    user.emergency_contact_name ?? ''
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    user.emergency_contact_phone ?? ''
  );
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? '');
  const [carModel, setCarModel] = useState(user.car_model ?? '');
  const [carColor, setCarColor] = useState(user.car_color ?? '');
  const [plateNumber, setPlateNumber] = useState(user.plate_number ?? '');
  const [savedMsg, setSavedMsg] = useState('');

  // Private 4-Doc Driver KYC upload & face modal state
  const [docMsg, setDocMsg] = useState('');
  const [docError, setDocError] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState<DriverDocKind | null>(null);
  const [submittingDriverApp, setSubmittingDriverApp] = useState(false);
  const [showFaceModal, setShowFaceModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ docId: string; title: string } | null>(null);

  const confirmedSeatBookings = driverBookings.filter((b) => b.status === 'confirmed');
  const isDriverAccount =
    user.role === 'driver_and_passenger' ||
    user.driver_verification_status === 'pending' ||
    user.driver_verification_status === 'approved';

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read file'));
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const nextUrl = reader.result;
        setAvatarUrl(nextUrl);
        void onUpdateProfile({ avatar_url: nextUrl });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile({
      full_name: fullName.trim() || user.full_name,
      avatar_url: avatarUrl || user.avatar_url,
      org_badge: orgBadge.trim() || undefined,
      emergency_contact_name: emergencyContactName.trim() || undefined,
      emergency_contact_phone: emergencyContactPhone.trim() || undefined,
      car_model: user.role === 'driver_and_passenger' ? carModel.trim() : undefined,
      car_color: user.role === 'driver_and_passenger' ? carColor.trim() : undefined,
      plate_number:
        user.role === 'driver_and_passenger' ? plateNumber.trim().toUpperCase() : undefined,
    });
    setSavedMsg('Profile saved');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const uploadSingleDoc = async (docKind: DriverDocKind, file: File) => {
    setDocError('');
    setDocMsg('');
    setUploadingDoc(docKind);
    try {
      const dataBase64 = await fileToBase64(file);
      const resp = await apiFetch('/api/documents/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docKind, fileName: file.name, dataBase64 }),
      });
      const data = (await resp.json()) as { user?: UserProfile; error?: string };
      if (!resp.ok || !data.user) {
        setDocError(data.error ?? 'Could not upload document.');
        return;
      }
      onUserReplaced(data.user);
      const labelMap: Record<DriverDocKind, string> = {
        cnic: 'CNIC',
        license: 'Driving License',
        vehicle_card: 'Vehicle Registration Card',
        face_selfie: 'Live Face Verification Selfie',
      };
      setDocMsg(`${labelMap[docKind]} uploaded privately for admin verification.`);
    } catch {
      setDocError('Error reading or uploading document.');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handlePrivateDocUpload = async (
    docKind: DriverDocKind,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadSingleDoc(docKind, file);
  };

  const handleApplyDriver = async () => {
    if (submittingDriverApp) return;
    setDocError('');
    setDocMsg('');
    setSubmittingDriverApp(true);
    try {
      const resp = await apiFetch('/api/profile/driver-application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          car_model: carModel,
          car_color: carColor,
          plate_number: plateNumber,
        }),
      });
      const data = (await resp.json()) as { user?: UserProfile; error?: string };
      if (!resp.ok || !data.user) {
        setDocError(data.error ?? 'Could not submit driver verification.');
        return;
      }
      onUserReplaced(data.user);
      setDocMsg(
        'All 4 KYC files & car details submitted to Admin! Your verification is now pending review.'
      );
    } catch {
      setDocError('Network error submitting driver application.');
    } finally {
      setSubmittingDriverApp(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Executive Profile Header Card */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <DriverAvatar name={user.full_name} avatarUrl={avatarUrl || user.avatar_url} size="lg" />
            <label
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0B1220] text-white flex items-center justify-center cursor-pointer border-2 border-white hover:bg-[#059669] transition-colors"
              title="Update profile picture"
            >
              <Camera className="w-3.5 h-3.5" />
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
            </label>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0B1220]">
                {user.full_name}
              </h1>
              {user.is_verified && <BadgeCheck className="w-5 h-5 text-[#059669]" />}
            </div>
            <p className="text-sm text-slate-500 font-mono mt-0.5">{user.phone_whatsapp}</p>
            <p className="text-xs text-[#059669] font-semibold mt-1">
              {user.role === 'admin'
                ? 'RouteMate Trust & Safety Admin'
                : user.role === 'driver_and_passenger' && user.is_verified
                ? 'Verified Driver + Passenger'
                : user.driver_verification_status === 'pending'
                ? 'Passenger · Driver Verification Pending'
                : 'Passenger Account'}
              {user.org_badge ? ` · ${user.org_badge}` : ''} · Rating {user.rating.toFixed(1)}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:items-end gap-2.5">
          <div className="px-4 py-2 rounded-2xl bg-[#F6F8FB] border border-slate-200/80 sm:text-right">
            <p className="text-[11px] text-slate-500 font-medium">RouteMate Wallet</p>
            <p className="font-mono text-base font-bold text-[#0B1220] tabular-nums">
              PKR {user.wallet_balance_pkr.toLocaleString()}
            </p>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-sm font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* DRIVER ACCOUNT FEATURE: Seat Confirmed + SMS Alert + Mutual Phone + In-App Chat Hub */}
      {isDriverAccount && (
        <section className="bg-[#0B1220] text-white rounded-3xl p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#10B981]">
                Driver Seat Confirmed Hub · Zero WhatsApp API Cost
              </p>
              <h2 className="font-display text-xl font-bold mt-1">
                Confirmed Seats ({confirmedSeatBookings.length})
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Whenever a passenger confirms a seat, an SMS alert is sent and their phone number
                &amp; live in-app chat unlock right here.
              </p>
            </div>
          </div>

          {confirmedSeatBookings.length === 0 ? (
            <div className="rounded-2xl bg-white/5 border border-white/10 p-5 text-xs text-slate-300">
              No confirmed passenger seats on your active rides right now. As soon as a passenger
              books a seat, their name, pickup stop, phone number, and in-app chat will appear
              here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {confirmedSeatBookings.map((booking) => {
                const ride = rides.find((r) => r.id === booking.ride_id);
                return (
                  <div
                    key={booking.id}
                    className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <DriverAvatar
                          name={booking.passenger_name ?? 'Passenger'}
                          avatarUrl={booking.passenger_avatar}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="font-display text-sm font-bold text-white truncate">
                            {booking.passenger_name ?? 'Confirmed Passenger'}
                          </p>
                          <p className="text-[11px] text-emerald-300 font-medium">
                            Seat Confirmed · {booking.seats_booked} seat(s) · SMS Alert Sent
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#10B981] shrink-0">
                        PKR {booking.total_fare_pkr.toLocaleString()}
                      </span>
                    </div>

                    {ride && (
                      <p className="text-xs text-slate-200 truncate">
                        {ride.start_location} → {ride.destination} ({ride.departure_time})
                      </p>
                    )}

                    <div className="text-xs text-slate-300 space-y-1">
                      <p>
                        Pickup Stop: <strong className="text-white">{booking.pickup_stop}</strong>
                      </p>
                      {booking.passenger_phone && (
                        <p className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-[#10B981]" />
                          <a
                            href={`tel:${booking.passenger_phone.replace(/\s+/g, '')}`}
                            className="font-mono font-bold text-white hover:underline"
                          >
                            {booking.passenger_phone}
                          </a>
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenChat(booking)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>In-App Chat</span>
                      </button>
                      {booking.passenger_phone && (
                        <a
                          href={`tel:${booking.passenger_phone.replace(/\s+/g, '')}`}
                          className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Call Passenger</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Personal Details Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200/80 rounded-3xl p-6 space-y-5"
      >
        <h2 className="font-display text-base font-bold text-[#0B1220]">
          Personal Profile Details
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="prof-org" className="block text-xs font-semibold text-slate-700 mb-1">
              University / Company Affiliation
            </label>
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="prof-org"
                type="text"
                placeholder="e.g. NUTECH CS or PTCL HQ"
                value={orgBadge}
                onChange={(e) => setOrgBadge(e.target.value)}
                className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-emerg-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Trusted Emergency Contact Name
            </label>
            <input
              id="prof-emerg-name"
              type="text"
              placeholder="e.g. Father / Sister"
              value={emergencyContactName}
              onChange={(e) => setEmergencyContactName(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="prof-emerg-phone" className="block text-xs font-semibold text-slate-700 mb-1">
              Emergency Contact Mobile (+92)
            </label>
            <input
              id="prof-emerg-phone"
              type="tel"
              placeholder="+92 312 0009911"
              value={emergencyContactPhone}
              onChange={(e) => setEmergencyContactPhone(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] font-mono text-sm text-[#0B1220] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="text-xs font-semibold text-[#059669]">{savedMsg}</span>
          <button
            type="submit"
            className="min-h-[46px] px-6 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Save Personal Details
          </button>
        </div>
      </form>

      {/* Driver High-Security KYC: Vehicle Details + 4 Mandatory Documents */}
      {user.role !== 'admin' && (
        <div className="bg-white border border-slate-200/80 rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1220]">
                Driver High-Security KYC (4 Mandatory Documents)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                CNIC, Driving License, Vehicle Card &amp; Live Face Selfie are strictly private and
                only viewable by you and RouteMate Trust &amp; Safety admins.
              </p>
            </div>
            <span
              className={`text-xs font-bold ${
                user.role === 'driver_and_passenger' && user.is_verified
                  ? 'text-[#059669]'
                  : user.driver_verification_status === 'pending'
                  ? 'text-amber-700'
                  : 'text-slate-500'
              }`}
            >
              {user.role === 'driver_and_passenger' && user.is_verified
                ? 'Approved Driver'
                : user.driver_verification_status === 'pending'
                ? 'Pending Admin Review'
                : 'Passenger Only'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="prof-car" className="block text-xs font-semibold text-slate-700 mb-1">
                Car Model
              </label>
              <input
                id="prof-car"
                type="text"
                placeholder="Honda City 1.5"
                value={carModel}
                onChange={(e) => setCarModel(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-[#0B1220] focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label htmlFor="prof-color" className="block text-xs font-semibold text-slate-700 mb-1">
                Car Color
              </label>
              <input
                id="prof-color"
                type="text"
                placeholder="Lunar Silver"
                value={carColor}
                onChange={(e) => setCarColor(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-[#0B1220] focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label htmlFor="prof-plate" className="block text-xs font-semibold text-slate-700 mb-1">
                Number Plate
              </label>
              <input
                id="prof-plate"
                type="text"
                placeholder="ICT-4821"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm uppercase text-[#0B1220] focus:outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. CNIC */}
            <div className="p-3.5 rounded-2xl border-2 border-slate-200 bg-[#EEF3F7] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#06101F] truncate">
                  {user.cnic_verified
                    ? '1. CNIC Verified'
                    : user.cnic_file_name || '1. NADRA CNIC (Required)'}
                </p>
                {user.cnic_doc_id && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({ docId: user.cnic_doc_id!, title: 'My NADRA CNIC' })
                    }
                    className="text-[11px] font-bold text-[#059669] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                  >
                    <span>View My CNIC</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
              <label className="min-h-[40px] px-3 rounded-xl bg-white border-2 border-slate-200 hover:border-[#059669] text-xs font-bold text-[#06101F] flex items-center gap-1.5 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5 text-[#059669]" />
                <span>{uploadingDoc === 'cnic' ? 'Uploading...' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.pdf"
                  className="sr-only"
                  onChange={(e) => handlePrivateDocUpload('cnic', e)}
                />
              </label>
            </div>

            {/* 2. License */}
            <div className="p-3.5 rounded-2xl border-2 border-slate-200 bg-[#EEF3F7] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#06101F] truncate">
                  {user.license_verified
                    ? '2. Driving License Verified'
                    : user.license_file_name || '2. Driving License (Required)'}
                </p>
                {user.license_doc_id && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        docId: user.license_doc_id!,
                        title: 'My Driving License',
                      })
                    }
                    className="text-[11px] font-bold text-[#059669] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                  >
                    <span>View My License</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
              <label className="min-h-[40px] px-3 rounded-xl bg-white border-2 border-slate-200 hover:border-[#059669] text-xs font-bold text-[#06101F] flex items-center gap-1.5 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5 text-[#059669]" />
                <span>{uploadingDoc === 'license' ? 'Uploading...' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.pdf"
                  className="sr-only"
                  onChange={(e) => handlePrivateDocUpload('license', e)}
                />
              </label>
            </div>

            {/* 3. Vehicle Card */}
            <div className="p-3.5 rounded-2xl border-2 border-slate-200 bg-[#EEF3F7] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#06101F] truncate">
                  {user.vehicle_card_verified
                    ? '3. Vehicle Card Verified'
                    : user.vehicle_card_file_name || '3. Vehicle Card / Smart Card'}
                </p>
                {user.vehicle_card_doc_id && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        docId: user.vehicle_card_doc_id!,
                        title: 'My Vehicle Registration Card',
                      })
                    }
                    className="text-[11px] font-bold text-[#059669] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                  >
                    <span>View Vehicle Card</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
              <label className="min-h-[40px] px-3 rounded-xl bg-white border-2 border-slate-200 hover:border-[#059669] text-xs font-bold text-[#06101F] flex items-center gap-1.5 cursor-pointer shrink-0">
                <Car className="w-3.5 h-3.5 text-[#059669]" />
                <span>{uploadingDoc === 'vehicle_card' ? 'Uploading...' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.pdf"
                  className="sr-only"
                  onChange={(e) => handlePrivateDocUpload('vehicle_card', e)}
                />
              </label>
            </div>

            {/* 4. Face Verification */}
            <div className="p-3.5 rounded-2xl border-2 border-slate-200 bg-[#EEF3F7] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#06101F] truncate">
                  {user.face_verified
                    ? '4. Face Identity Verified'
                    : user.face_selfie_file_name || '4. Live Face Selfie (Required)'}
                </p>
                {user.face_selfie_doc_id && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        docId: user.face_selfie_doc_id!,
                        title: 'My Face Verification Selfie',
                      })
                    }
                    className="text-[11px] font-bold text-[#059669] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                  >
                    <span>View Face Photo</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowFaceModal(true)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06101F] hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ScanFace className="w-3.5 h-3.5 text-[#34D399]" />
                <span>{uploadingDoc === 'face_selfie' ? 'Saving...' : 'Verify Face'}</span>
              </button>
            </div>
          </div>

          {docMsg && (
            <p className="text-xs font-bold text-[#047857] bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
              {docMsg}
            </p>
          )}
          {docError && (
            <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {docError}
            </p>
          )}

          {!(user.role === 'driver_and_passenger' && user.is_verified) && (
            <button
              type="button"
              disabled={submittingDriverApp}
              onClick={handleApplyDriver}
              className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-bold cursor-pointer shadow-md shadow-emerald-600/20"
            >
              {submittingDriverApp
                ? 'Sending Documents to Admin...'
                : 'Send All 4 Documents to Admin for Verification'}
            </button>
          )}
        </div>
      )}

      {/* Support, Complaints & Terms Card */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1220]">
              Support, Terms &amp; My Complaints
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Overcharged fare, route issue, or safety concern? Report directly to RouteMate HQ.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-[#0B1220] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#059669]" />
              <span>Terms &amp; Policy</span>
            </button>
            <button
              type="button"
              onClick={onOpenComplaint}
              className="min-h-[44px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <MessageSquareWarning className="w-4 h-4" />
              <span>Add Complaint</span>
            </button>
          </div>
        </div>

        {complaints.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {complaints.map((c) => (
              <div key={c.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0B1220]">
                    {c.ticket_code} · {c.category.replace('_', ' ')}
                  </p>
                  <p className="text-slate-600 mt-0.5 line-clamp-2">{c.description}</p>
                </div>
                <span className="font-semibold text-[#059669] whitespace-nowrap shrink-0 capitalize">
                  {c.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence>
        {showFaceModal && (
          <FaceCaptureModal
            onClose={() => setShowFaceModal(false)}
            onCaptureComplete={(file) => {
              void uploadSingleDoc('face_selfie', file);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showTermsModal && <TermsModal onClose={() => setShowTermsModal(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {previewDoc && (
          <PrivateDocumentPreviewModal
            docId={previewDoc.docId}
            title={previewDoc.title}
            onClose={() => setPreviewDoc(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
