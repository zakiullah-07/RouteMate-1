import React, { useEffect, useState } from 'react';
import { Car, CheckCircle2, Clock, MapPin, PhoneCall, ShieldCheck, Star } from 'lucide-react';
import type { SafetyTrackPayload, TripStage } from '../types/routemate';
import { RouteMapWidget } from './RouteMapWidget';
import { apiFetch } from '../lib/api';

interface PublicSafetyTrackScreenProps {
  shareToken: string;
  quotaExceeded: boolean;
  onExitToApp: () => void;
}

const STAGE_LABEL: Record<TripStage, string> = {
  scheduled: 'Scheduled',
  driver_on_way: 'Driver on the Way',
  driver_arrived: 'Driver Arrived at Pickup',
  in_progress: 'Trip In Progress',
  completed: 'Trip Completed',
};

export const PublicSafetyTrackScreen: React.FC<PublicSafetyTrackScreenProps> = ({
  shareToken,
  quotaExceeded,
  onExitToApp,
}) => {
  const [tracking, setTracking] = useState<SafetyTrackPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const resp = await apiFetch(`/api/safety/track/${encodeURIComponent(shareToken)}`);
        const data = (await resp.json()) as { tracking?: SafetyTrackPayload; error?: string };
        if (!active) return;
        if (!resp.ok || !data.tracking) {
          setError(data.error ?? 'Trip link expired or unavailable.');
        } else {
          setTracking(data.tracking);
          setError(null);
        }
      } catch {
        if (active) setError('Unable to fetch live trip update.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(load, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [shareToken]);

  return (
    <div className="min-h-screen bg-[#F6F8FB] py-6 px-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#059669] text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base text-[#0B1220]">RouteMate Live Safety Tracker</h1>
              <p className="text-[11px] text-[#64748B]">Shared by passenger · Auto-refreshes every 8s</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitToApp}
            className="text-xs font-bold text-[#059669] hover:underline cursor-pointer"
          >
            Open App
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-8 text-center text-sm text-[#64748B]">
            Loading live trip map...
          </div>
        ) : error || !tracking ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-2">
            <p className="text-sm font-bold text-rose-700">{error ?? 'Tracking link unavailable.'}</p>
            <button
              type="button"
              onClick={onExitToApp}
              className="px-4 py-2 rounded-xl bg-[#0B1220] text-white text-xs font-bold cursor-pointer"
            >
              Go to RouteMate Home
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#E5E9F0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#64748B] font-semibold">Route</p>
                <p className="font-bold text-sm text-[#0B1220]">
                  {tracking.route_from} → {tracking.route_to}
                </p>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                  tracking.active
                    ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                    : 'bg-slate-100 text-[#475569] border-slate-200'
                }`}
              >
                {STAGE_LABEL[tracking.trip_stage]}
              </span>
            </div>

            <div className="p-4">
              <RouteMapWidget
                origin={tracking.start_coords}
                originLabel={tracking.route_from}
                destination={tracking.dest_coords}
                destinationLabel={tracking.route_to}
                customPin={tracking.pickup_coords}
                customPinLabel={`Pickup: ${tracking.pickup_stop}`}
                liveDriverLocation={tracking.live_driver_location}
                heightClass="h-[260px]"
                quotaExceeded={quotaExceeded}
              />
            </div>

            <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#E5E9F0] bg-[#F8FAFC] p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">Vehicle &amp; Driver</p>
                <p className="font-bold text-[#0B1220] flex items-center gap-1.5">
                  <Car className="w-3.5 h-3.5 text-[#059669]" />
                  <span>
                    {tracking.driver_first_name} ({tracking.driver_rating.toFixed(1)}{' '}
                    <Star className="w-3 h-3 inline text-amber-500 fill-amber-500" />)
                  </span>
                </p>
                <p className="text-[#475569]">
                  {tracking.car_color} {tracking.car_model} ·{' '}
                  <strong className="font-mono text-[#0B1220]">{tracking.plate_number}</strong>
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E9F0] bg-[#F8FAFC] p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">Pickup &amp; Time</p>
                <p className="font-bold text-[#0B1220] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-600" />
                  <span>{tracking.pickup_stop}</span>
                </p>
                <p className="text-[#475569] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Departure {tracking.departure_time}</span>
                </p>
              </div>
            </div>

            <div className="px-4 pb-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
              <span className="text-[11px] text-[#64748B] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                <span>Admin-verified driver KYC on file</span>
              </span>
              <div className="flex items-center gap-2">
                <a
                  href="tel:15"
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Police 15</span>
                </a>
                <a
                  href="tel:1122"
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Rescue 1122</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
