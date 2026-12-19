import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, Clock, Plus, Repeat, Trash2, User, X } from 'lucide-react';
import {
  INTER_CITY_LOCATIONS,
  INTRA_CITY_LOCATIONS,
  TODAY_ISO,
  resolveLocationCoords,
} from '../data/mockData';
import { GeoPoint, Ride, RideType, RouteStop } from '../types/routemate';
import { PlacesSearchInput, RouteMapWidget } from './RouteMapWidget';

interface PostRideModalProps {
  driverId: string;
  driverDefaultName: string;
  quotaExceeded?: boolean;
  onClose: () => void;
  onPublishRide: (ride: Ride & { driverName?: string }) => Promise<string | null>;
}

export function PostRideModal({
  driverId,
  driverDefaultName,
  quotaExceeded = false,
  onClose,
  onPublishRide,
}: PostRideModalProps) {
  const [driverName, setDriverName] = useState(driverDefaultName);
  const [rideType, setRideType] = useState<RideType>('intra_city');
  const [startLocation, setStartLocation] = useState('Alipur Farash');
  const [startCoords, setStartCoords] = useState<GeoPoint>(() =>
    resolveLocationCoords('Alipur Farash')
  );
  const [destination, setDestination] = useState('NUTECH University (I-12)');
  const [destCoords, setDestCoords] = useState<GeoPoint>(() =>
    resolveLocationCoords('NUTECH University (I-12)')
  );
  const [waypoints, setWaypoints] = useState<RouteStop[]>([
    { name: 'Khanna Pul', eta: '07:45 AM' },
    { name: 'Faizabad Interchange', eta: '08:00 AM' },
  ]);
  const [rideDate, setRideDate] = useState(TODAY_ISO);
  const [departureTime, setDepartureTime] = useState('07:30 AM');
  const [isRecurring, setIsRecurring] = useState(true);
  const [totalSeats, setTotalSeats] = useState(3);
  const [farePerSeat, setFarePerSeat] = useState('250');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const suggestions = rideType === 'inter_city' ? INTER_CITY_LOCATIONS : INTRA_CITY_LOCATIONS;

  const handleRideTypeSwitch = (nextType: RideType) => {
    setRideType(nextType);
    if (nextType === 'inter_city') {
      setStartLocation('Abbottabad (Mandian)');
      setStartCoords(resolveLocationCoords('Abbottabad (Mandian)'));
      setDestination('Islamabad (Zero Point)');
      setDestCoords(resolveLocationCoords('Islamabad (Zero Point)'));
      setWaypoints([{ name: 'Havelian Interchange', eta: '07:10 AM' }]);
      setIsRecurring(false);
      setFarePerSeat('850');
    } else {
      setStartLocation('Alipur Farash');
      setStartCoords(resolveLocationCoords('Alipur Farash'));
      setDestination('NUTECH University (I-12)');
      setDestCoords(resolveLocationCoords('NUTECH University (I-12)'));
      setWaypoints([
        { name: 'Khanna Pul', eta: '07:45 AM' },
        { name: 'Faizabad Interchange', eta: '08:00 AM' },
      ]);
      setIsRecurring(true);
      setFarePerSeat('250');
    }
  };

  const addStop = () => {
    setWaypoints((prev) => [...prev, { name: '', eta: '08:15 AM' }]);
  };

  const updateStop = (index: number, field: keyof RouteStop, value: string) => {
    setWaypoints((prev) =>
      prev.map((stop, idx) => (idx === index ? { ...stop, [field]: value } : stop))
    );
  };

  const removeStop = (index: number) => {
    setWaypoints((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (driverName.trim().length < 3) {
      setError('Please enter your Driver Name (at least 3 characters).');
      return;
    }

    if (!startLocation.trim() || !destination.trim()) {
      setError('Please enter both Start Location and Destination.');
      return;
    }

    const parsedFare = parseInt(farePerSeat, 10);
    if (Number.isNaN(parsedFare) || parsedFare < 50) {
      setError('Enter a valid fare per seat in PKR (minimum PKR 50).');
      return;
    }

    const cleanedWaypoints = waypoints.filter((w) => w.name.trim().length > 0);

    const newRide: Ride & { driverName?: string } = {
      id: `ride-${Date.now()}`,
      driver_id: driverId,
      driverName: driverName.trim(),
      ride_type: rideType,
      start_location: startLocation.trim(),
      destination: destination.trim(),
      start_coords: startCoords,
      dest_coords: destCoords,
      waypoints: cleanedWaypoints,
      ride_date: rideDate || TODAY_ISO,
      departure_time: departureTime.trim() || '08:00 AM',
      is_recurring: isRecurring,
      total_seats: totalSeats,
      available_seats: totalSeats,
      fare_per_seat: parsedFare,
      status: 'active',
      trip_stage: 'scheduled',
      notes: notes.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const serverError = await onPublishRide(newRide);
      if (serverError) {
        setError(serverError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#06101F]/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-ride-title"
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

        <div className="px-5 py-4 bg-[#06101F] text-white flex items-center justify-between shrink-0">
          <div>
            <h2 id="post-ride-title" className="font-display text-lg font-bold">
              Offer a Ride
            </h2>
            <p className="text-xs text-emerald-200/85 mt-0.5">
              Share empty seats with verified commuters along your route
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offer ride modal"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4">
          <div>
            <label htmlFor="post-driver-name" className="block text-xs font-bold text-[#06101F] mb-1">
              Driver Name (Shown to Passengers) *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#059669] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="post-driver-name"
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full min-h-[46px] pl-9 pr-3 rounded-xl border-2 border-slate-200 focus:border-[#059669] text-base sm:text-sm text-[#06101F] font-semibold focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 p-1 bg-slate-200/80 rounded-xl">
            <button
              type="button"
              onClick={() => handleRideTypeSwitch('intra_city')}
              className={`min-h-[44px] rounded-lg text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                rideType === 'intra_city'
                  ? 'bg-[#059669] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#06101F]'
              }`}
            >
              Within City
            </button>
            <button
              type="button"
              onClick={() => handleRideTypeSwitch('inter_city')}
              className={`min-h-[44px] rounded-lg text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                rideType === 'inter_city'
                  ? 'bg-[#06101F] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#06101F]'
              }`}
            >
              City-to-City
            </button>
          </div>

          <datalist id="routemate-locations">
            {suggestions.map((loc) => (
              <option key={loc} value={loc} />
            ))}
          </datalist>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <PlacesSearchInput
              label="Start Location"
              value={startLocation}
              placeholder="e.g. Alipur Farash"
              coords={startCoords}
              quotaExceeded={quotaExceeded}
              presets={suggestions}
              onChangeText={(txt) => {
                setStartLocation(txt);
                setStartCoords(resolveLocationCoords(txt, startCoords));
              }}
              onSelectPlace={(addr, coords) => {
                setStartLocation(addr);
                setStartCoords(coords);
              }}
            />

            <PlacesSearchInput
              label="Destination"
              value={destination}
              placeholder="e.g. NUTECH University"
              coords={destCoords}
              quotaExceeded={quotaExceeded}
              presets={suggestions}
              onChangeText={(txt) => {
                setDestination(txt);
                setDestCoords(resolveLocationCoords(txt, destCoords));
              }}
              onSelectPlace={(addr, coords) => {
                setDestination(addr);
                setDestCoords(coords);
              }}
            />
          </div>

          <RouteMapWidget
            origin={startCoords}
            originLabel={startLocation}
            destination={destCoords}
            destinationLabel={destination}
            heightClass="h-[165px]"
            quotaExceeded={quotaExceeded}
          />

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#06101F]">
                Intermediate Route Stops
              </span>
              <button
                type="button"
                onClick={addStop}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#059669] hover:text-[#047857] min-h-[36px] px-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stop</span>
              </button>
            </div>

            {waypoints.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No intermediate stops added. Passengers will board at Start Location.
              </p>
            ) : (
              <div className="space-y-2">
                {waypoints.map((stop, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      list="routemate-locations"
                      type="text"
                      placeholder={`Stop ${idx + 1} (e.g. Khanna Pul)`}
                      value={stop.name}
                      onChange={(e) => updateStop(idx, 'name', e.target.value)}
                      className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border-2 border-slate-200 focus:border-[#059669] text-base sm:text-sm text-[#06101F] focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="07:45 AM"
                      value={stop.eta}
                      onChange={(e) => updateStop(idx, 'eta', e.target.value)}
                      className="w-24 sm:w-28 min-h-[44px] px-2.5 rounded-xl border-2 border-slate-200 focus:border-[#059669] font-mono text-xs text-[#06101F] focus:outline-none shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => removeStop(idx)}
                      aria-label={`Remove stop ${idx + 1}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-slate-200 hover:bg-red-50 hover:text-red-600 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="post-date" className="block text-xs font-bold text-[#06101F] mb-1">
                Departure Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="post-date"
                  type="date"
                  value={rideDate}
                  onChange={(e) => setRideDate(e.target.value)}
                  className="w-full min-h-[46px] pl-9 pr-2 rounded-xl border-2 border-slate-200 focus:border-[#059669] font-mono text-xs sm:text-sm text-[#06101F] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="post-time" className="block text-xs font-bold text-[#06101F] mb-1">
                Departure Time
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="post-time"
                  type="text"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  placeholder="07:30 AM"
                  className="w-full min-h-[46px] pl-9 pr-3 rounded-xl border-2 border-slate-200 focus:border-[#059669] font-mono text-sm text-[#06101F] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="flex items-center gap-3">
              <Repeat className="w-4 h-4 text-[#059669] shrink-0" />
              <div>
                <p className="text-sm font-bold text-[#06101F]">Daily Repeat (Mon–Fri)</p>
                <p className="text-xs text-slate-600">
                  Ideal for daily university &amp; office commutes
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isRecurring}
              onClick={() => setIsRecurring((v) => !v)}
              className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                isRecurring ? 'bg-[#059669]' : 'bg-slate-300'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform ${
                  isRecurring ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-bold text-[#06101F] mb-1.5">
                Total Available Seats (1–4)
              </span>
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((seat) => (
                  <button
                    key={seat}
                    type="button"
                    onClick={() => setTotalSeats(seat)}
                    className={`min-h-[44px] rounded-xl font-mono text-sm font-bold border-2 transition-colors cursor-pointer ${
                      totalSeats === seat
                        ? 'bg-[#06101F] text-white border-[#06101F]'
                        : 'bg-white text-[#06101F] border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {seat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="post-fare" className="block text-xs font-bold text-[#06101F] mb-1.5">
                Fare per Seat (PKR)
              </label>
              <div className="flex items-stretch rounded-xl border-2 border-slate-200 focus-within:border-[#059669] overflow-hidden">
                <span className="px-3 bg-emerald-50 border-r border-slate-200 flex items-center font-mono text-xs font-bold text-[#047857]">
                  PKR
                </span>
                <input
                  id="post-fare"
                  type="number"
                  min={50}
                  step={10}
                  value={farePerSeat}
                  onChange={(e) => setFarePerSeat(e.target.value)}
                  className="w-full min-h-[44px] px-3 font-mono text-base sm:text-sm font-bold text-[#06101F] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="post-notes" className="block text-xs font-bold text-[#06101F] mb-1">
              Trip Notes (Optional)
            </label>
            <input
              id="post-notes"
              type="text"
              placeholder="e.g. AC on, punctual departure, 1 small backpack per passenger"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border-2 border-slate-200 focus:border-[#059669] text-base sm:text-sm text-[#06101F] focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-xl font-semibold">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[50px] rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.99] text-white font-bold text-sm cursor-pointer transition-all shadow-md shadow-emerald-600/25"
          >
            {submitting ? 'Publishing...' : 'Publish Ride Now'}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
