import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  MessageSquare,
  PhoneCall,
  Share2,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Booking, PublicDriverProfile, Ride, UserProfile } from '../types/routemate';

interface SafetyShieldModalProps {
  booking: Booking;
  ride: Ride;
  driver?: PublicDriverProfile;
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onClose: () => void;
}

export const SafetyShieldModal: React.FC<SafetyShieldModalProps> = ({
  booking,
  ride,
  driver,
  currentUser,
  onUserUpdated,
  onClose,
}) => {
  const [sosLoading, setSosLoading] = useState(false);
  const [sosLogged, setSosLogged] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [contactName, setContactName] = useState(currentUser.emergency_contact_name ?? '');
  const [contactPhone, setContactPhone] = useState(currentUser.emergency_contact_phone ?? '');
  const [savingContact, setSavingContact] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const shareUrl = booking.live_share_token
    ? `${window.location.origin}/?track=${encodeURIComponent(booking.live_share_token)}`
    : window.location.href;

  const sosMessageText = `URGENT RouteMate Ride Safety Alert: ${currentUser.full_name} is on ${ride.start_location} -> ${ride.destination} (Pickup: ${booking.pickup_stop}, ${ride.departure_time}). Driver: ${driver?.full_name ?? 'Driver'} (${driver?.car_color ?? ''} ${driver?.car_model ?? ''}, Plate: ${driver?.plate_number ?? 'N/A'}). Track Live: ${shareUrl}`;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setFeedback('Could not copy automatically — copy URL from SMS preview.');
    }
  };

  const handleCopySosDetails = async () => {
    try {
      await navigator.clipboard.writeText(sosMessageText);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    } catch {
      setFeedback('Could not copy automatically.');
    }
  };

  const handleSaveTrustedContact = async () => {
    if (!contactName.trim() || !contactPhone.trim()) {
      setFeedback('Enter both emergency contact name and mobile number.');
      return;
    }
    setSavingContact(true);
    setFeedback(null);
    try {
      const resp = await apiFetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emergency_contact_name: contactName.trim(),
          emergency_contact_phone: contactPhone.trim(),
        }),
      });
      const data = (await resp.json()) as { user?: UserProfile; error?: string };
      if (!resp.ok || !data.user) {
        setFeedback(data.error ?? 'Could not update emergency contact.');
      } else {
        onUserUpdated(data.user);
        setFeedback('Trusted emergency contact saved.');
      }
    } catch {
      setFeedback('Network error updating contact.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleTriggerSos = async () => {
    setSosLoading(true);
    setFeedback(null);

    const postSos = async (lat?: number, lng?: number) => {
      try {
        const resp = await apiFetch(`/api/bookings/${booking.id}/sos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng, note: 'Passenger triggered Live Safety Shield SOS' }),
        });
        if (resp.ok) {
          setSosLogged(true);
          setFeedback('RouteMate Trust & Safety Admin has been alerted with your trip details.');
        } else {
          const data = (await resp.json()) as { error?: string };
          setFeedback(data.error ?? 'Could not log SOS alert.');
        }
      } catch {
        setFeedback('Could not reach RouteMate SOS server. Call 15 or 1122 immediately.');
      } finally {
        setSosLoading(false);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void postSos(pos.coords.latitude, pos.coords.longitude),
        () => void postSos(),
        { timeout: 3000 }
      );
    } else {
      await postSos();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1220]/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#E5E9F0] shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="bg-rose-600 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5" />
            <div>
              <h3 className="font-bold text-base leading-tight">Live Trip Safety Shield</h3>
              <p className="text-[11px] text-rose-100">
                Quick Pakistan emergency services &amp; live route sharing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {feedback && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
              {feedback}
            </div>
          )}

          {/* Quick Emergency Dial (15 / 1122 / 130) */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-2">
              Quick Emergency Helpline Dial
            </p>
            <div className="grid grid-cols-3 gap-2">
              <a
                href="tel:15"
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100 font-bold text-xs"
              >
                <PhoneCall className="w-4 h-4 text-rose-600" />
                <span>Police 15</span>
              </a>
              <a
                href="tel:1122"
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 font-bold text-xs"
              >
                <PhoneCall className="w-4 h-4 text-amber-600" />
                <span>Rescue 1122</span>
              </a>
              <a
                href="tel:130"
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 hover:bg-slate-100 font-bold text-xs"
              >
                <PhoneCall className="w-4 h-4 text-slate-700" />
                <span>Motorway 130</span>
              </a>
            </div>
          </div>

          {/* Share Live Ride Link */}
          <div className="rounded-xl border border-[#E5E9F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B1220]">
                <Share2 className="w-4 h-4 text-[#059669]" />
                <span>Share Live Trip Tracking Link</span>
              </div>
              <span className="text-[10px] font-bold text-[#059669] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                Read-Only Map
              </span>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Anyone with this private link can follow your live driver location, plate number (
              <strong className="font-mono">{driver?.plate_number ?? 'Verified'}</strong>), and
              trip stage until arrival.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="h-10 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedLink ? 'Live Link Copied!' : 'Copy Live Track Link'}</span>
              </button>
              <a
                href={`sms:${encodeURIComponent(
                  currentUser.emergency_contact_phone?.replace(/\s+/g, '') || ''
                )}?body=${encodeURIComponent(sosMessageText)}`}
                className="h-10 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0B1220] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4 text-[#059669]" />
                <span>SMS Family + Track Link</span>
              </a>
            </div>
          </div>

          {/* Trusted Emergency Contact */}
          <div className="rounded-xl border border-[#E5E9F0] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B1220]">
              <UserCheck className="w-4 h-4 text-[#059669]" />
              <span>Trusted Emergency Contact</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact Name (e.g. Father / Brother)"
                className="h-10 px-3 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#0B1220]"
              />
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+92 300 1234567"
                className="h-10 px-3 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#0B1220]"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveTrustedContact}
              disabled={savingContact}
              className="text-xs font-bold text-[#059669] hover:underline cursor-pointer disabled:opacity-50"
            >
              {savingContact ? 'Saving...' : 'Save Emergency Contact'}
            </button>
          </div>

          {/* Alert RouteMate Trust & Safety + Copy SOS Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleTriggerSos}
              disabled={sosLoading || sosLogged}
              className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>
                {sosLogged
                  ? 'Safety Team Alerted'
                  : sosLoading
                  ? 'Sending SOS...'
                  : 'Alert RouteMate SOS Desk'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCopySosDetails}
              className="h-11 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0B1220] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedMsg ? <CheckCircle2 className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedMsg ? 'SOS Details Copied' : 'Copy Full SOS Details'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
