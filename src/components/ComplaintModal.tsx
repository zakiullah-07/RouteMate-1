import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, MessageSquareWarning, Send, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  Complaint,
  ComplaintCategory,
  PublicDriverProfile,
  Ride,
  UserProfile,
} from '../types/routemate';

interface ComplaintModalProps {
  currentUser: UserProfile;
  prefilledRide?: Ride | null;
  prefilledDriver?: PublicDriverProfile | UserProfile | null;
  onClose: () => void;
  onSubmitComplaint: (complaint: Complaint) => void;
}

const CATEGORIES: { id: ComplaintCategory; label: string; hint: string }[] = [
  {
    id: 'fare_overcharge',
    label: 'Fare Overcharge',
    hint: 'Driver asked for more PKR than listed on RouteMate',
  },
  {
    id: 'driver_behavior',
    label: 'Driver / Rider Behavior',
    hint: 'Rude behavior, late arrival, or unverified vehicle',
  },
  {
    id: 'route_issue',
    label: 'Route or Stop Issue',
    hint: 'Did not stop at selected pickup/drop-off point',
  },
  {
    id: 'safety_concern',
    label: 'Safety Concern',
    hint: 'Rash driving or vehicle condition concern',
  },
  {
    id: 'other',
    label: 'Other Issue',
    hint: 'Any other feedback or complaint for RouteMate team',
  },
];

export function ComplaintModal({
  prefilledRide,
  prefilledDriver,
  onClose,
  onSubmitComplaint,
}: ComplaintModalProps) {
  const [category, setCategory] = useState<ComplaintCategory>('fare_overcharge');
  const [driverName, setDriverName] = useState(prefilledDriver?.full_name ?? '');
  const [driverPlate, setDriverPlate] = useState(prefilledDriver?.plate_number ?? '');
  const [routeSummary, setRouteSummary] = useState(
    prefilledRide ? `${prefilledRide.start_location} → ${prefilledRide.destination}` : ''
  );
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<Complaint | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (description.trim().length < 10) {
      setError('Please describe what happened (at least 10 characters) so our team can take action.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await apiFetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ride_id: prefilledRide?.id,
          driver_name: driverName.trim() || undefined,
          driver_plate: driverPlate.trim().toUpperCase() || undefined,
          route_summary: routeSummary.trim() || undefined,
          category,
          description: description.trim(),
        }),
      });
      const data = (await resp.json()) as { complaint?: Complaint; error?: string };
      if (!resp.ok || !data.complaint) {
        setError(data.error ?? 'Could not submit complaint.');
        return;
      }
      onSubmitComplaint(data.complaint);
      setSubmittedTicket(data.complaint);
    } catch {
      setError('Network error while sending complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1220]/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complaint-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200/80 max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div>
              <h2 id="complaint-modal-title" className="font-display text-lg font-bold text-[#0B1220]">
                File a Complaint
              </h2>
              <p className="text-xs text-slate-500">
                Sent directly to RouteMate Trust &amp; Safety team
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close complaint modal"
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {submittedTicket ? (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8 text-[#059669]" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-[#0B1220]">
                  Complaint Received
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Your report has been sent directly to our support team for immediate review.
                </p>
              </div>
              <div className="bg-[#F6F8FB] border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Ticket Reference</span>
                  <span className="font-mono font-bold text-[#0B1220]">
                    {submittedTicket.ticket_code}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Reporter Mobile</span>
                  <span className="font-mono font-semibold text-[#0B1220]">
                    {submittedTicket.reporter_phone}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="font-semibold text-[#059669]">Received by Support</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[48px] rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-2">
                  Issue Category
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CATEGORIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        category === item.id
                          ? 'border-[#059669] bg-emerald-50/40'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#0B1220]">{item.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{item.hint}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cmp-driver" className="block text-xs font-semibold text-slate-700 mb-1">
                    Driver Name (Optional)
                  </label>
                  <input
                    id="cmp-driver"
                    type="text"
                    placeholder="e.g. Usman Jadoon"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cmp-plate" className="block text-xs font-semibold text-slate-700 mb-1">
                    Car Number Plate (Optional)
                  </label>
                  <input
                    id="cmp-plate"
                    type="text"
                    placeholder="e.g. ABT-719"
                    value={driverPlate}
                    onChange={(e) => setDriverPlate(e.target.value.toUpperCase())}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 focus:border-[#059669] font-mono text-sm uppercase text-[#0B1220] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cmp-route" className="block text-xs font-semibold text-slate-700 mb-1">
                  Route / Ride Info (Optional)
                </label>
                <input
                  id="cmp-route"
                  type="text"
                  placeholder="e.g. Abbottabad → Islamabad (06:30 AM)"
                  value={routeSummary}
                  onChange={(e) => setRouteSummary(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cmp-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Describe Your Complaint
                </label>
                <textarea
                  id="cmp-desc"
                  rows={4}
                  placeholder="Example: Driver listed PKR 850 per seat on RouteMate but demanded PKR 1,200 at drop-off..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#0B1220] focus:outline-none"
                />
              </div>

              {error && (
                <p className="text-xs text-red-600 bg-red-50 px-3.5 py-2.5 rounded-xl font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-5 rounded-xl bg-[#0B1220] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4 text-[#10B981]" />
                <span>{submitting ? 'Sending to RouteMate Team...' : 'Submit Complaint Directly'}</span>
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
