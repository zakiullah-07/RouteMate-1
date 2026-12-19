import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, FileText, ShieldCheck, Users, Car, X } from 'lucide-react';

interface TermsModalProps {
  onClose: () => void;
  onAccept?: () => void;
  alreadyAccepted?: boolean;
}

type TermsTab = 'liability' | 'passenger' | 'driver';

export function TermsModal({ onClose, onAccept, alreadyAccepted = false }: TermsModalProps) {
  const [activeTab, setActiveTab] = useState<TermsTab>('liability');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1220]/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 32 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200/80 max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0B1220] text-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#10B981]" />
            </div>
            <div>
              <h2 id="terms-modal-title" className="font-display text-lg font-bold text-[#0B1220]">
                RouteMate Terms, Conditions &amp; Liability Policy
              </h2>
              <p className="text-xs text-slate-500">
                Pakistan Inter-City &amp; Intra-City Carpooling Agreement · Version 2026.1
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close terms modal"
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-100 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('liability')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'liability'
                ? 'bg-[#0B1220] text-white'
                : 'bg-slate-100 text-slate-600 hover:text-[#0B1220]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Zero-Liability &amp; General</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('passenger')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'passenger'
                ? 'bg-[#0B1220] text-white'
                : 'bg-slate-100 text-slate-600 hover:text-[#0B1220]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Passenger Terms</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('driver')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'driver'
                ? 'bg-[#0B1220] text-white'
                : 'bg-slate-100 text-slate-600 hover:text-[#0B1220]'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            <span>Driver Safety &amp; KYC</span>
          </button>
        </div>

        {/* Scrollable Legal Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm text-slate-700 leading-relaxed">
          {activeTab === 'liability' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/80 space-y-2">
                <p className="font-display text-sm font-bold text-amber-950 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Important Zero-Liability Disclaimer (Platform Intermediary Notice)</span>
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  RouteMate is strictly a digital seat-sharing &amp; commuter coordination platform—not
                  a transport operator, taxi company, or carrier. <strong>RouteMate bears zero legal
                  or financial liability for any loss, theft, luggage damage, delay, accident,
                  personal injury, property loss, or dispute</strong> arising between drivers and
                  passengers (RouteMate kisi bhi kisim ke nuqasan, chori, haadse, ya mali/jani
                  nuqasan ka zimadar nahi hoga). All rides are undertaken voluntarily at the mutual
                  risk and discretion of the participating commuters.
                </p>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-slate-600">
                <div>
                  <h3 className="font-display font-bold text-[#0B1220] mb-1">
                    1. Independent Peer-to-Peer Relationship
                  </h3>
                  <p>
                    Drivers are independent private commuters sharing empty seats to split fuel and
                    motorway toll costs—not employees, agents, or contractors of RouteMate. Modeled
                    on global mobility standards (Uber, Careem, inDrive), RouteMate facilitates
                    discovery, booking confirmation, SMS alerts, and in-app chat only.
                  </p>
                </div>
                <div>
                  <h3 className="font-display font-bold text-[#0B1220] mb-1">
                    2. Privacy &amp; Contact Sharing Rules
                  </h3>
                  <p>
                    Phone numbers remain hidden on public ride listings. Your +92 mobile number is
                    shared solely with your confirmed ride counterpart after seat confirmation.
                    Misuse, spam, harassment, or off-platform solicitation results in permanent
                    account termination.
                  </p>
                </div>
                <div>
                  <h3 className="font-display font-bold text-[#0B1220] mb-1">
                    3. Governing Law &amp; Account Suspension
                  </h3>
                  <p>
                    These terms are governed by the applicable laws of the Islamic Republic of
                    Pakistan. RouteMate reserves the right to suspend any account immediately upon
                    fraudulent KYC documents, fare overcharging complaints, or unsafe conduct.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'passenger' && (
            <div className="space-y-3.5 text-xs sm:text-sm text-slate-600">
              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <ShieldCheck className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                <p className="text-xs text-[#0B1220]">
                  Passengers enjoy verified vehicle details (Model, Color, Plate), post-booking
                  in-app chat, Emergency SOS sharing, and direct complaint reporting.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  1. Punctuality &amp; Pickup Etiquette
                </h3>
                <p>
                  Arrive at your selected pickup stop (or custom &ldquo;Other&rdquo; stop) at least
                  5–10 minutes prior to the scheduled departure time. Drivers may depart if a
                  passenger is unreachable after reasonable coordination via in-app chat or phone.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  2. Agreed PKR Fare &amp; Cancellation
                </h3>
                <p>
                  Pay the exact fare displayed at the time of booking via Cash or RouteMate Wallet.
                  If plans change, cancel your seat before departure so the seat returns to the
                  public pool. Repeated no-shows may restrict booking privileges.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  3. Personal Belongings &amp; Prohibited Items
                </h3>
                <p>
                  Carry only standard personal luggage agreed with the driver. Illegal substances,
                  weapons, hazardous materials, or unsealed valuables are strictly forbidden.
                  Passengers remain solely responsible for their personal belongings and valuables.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  4. Respectful Conduct &amp; Zero Harassment
                </h3>
                <p>
                  Maintain courteous behavior toward the driver and co-passengers. Any form of
                  harassment, intimidation, smoking without consent, or false complaint submission is
                  grounds for an immediate ban.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'driver' && (
            <div className="space-y-3.5 text-xs sm:text-sm text-slate-600">
              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80">
                <ShieldCheck className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                <p className="text-xs text-emerald-950">
                  Driver accounts require mandatory verification of CNIC, Driving License, Vehicle
                  Registration Card, and Live Face Verification Selfie prior to posting rides.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  1. Authentic KYC &amp; Face Verification
                </h3>
                <p>
                  Drivers warrant that their uploaded NADRA CNIC, provincial/ITP Driving License,
                  Vehicle Registration Card (Smart Card / Book), and live face verification photo
                  are genuine, valid, and belong strictly to the account holder. Allowing an
                  unregistered third party to drive under your profile is strictly prohibited.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  2. Vehicle Roadworthiness &amp; Traffic Compliance
                </h3>
                <p>
                  Vehicles must match the exact model, color, and number plate listed on RouteMate,
                  carry valid motor tax/documents, functioning seatbelts, and comply with National
                  Highways &amp; Motorway Police (NHMP) speed limits and local traffic laws.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  3. Fare Integrity (Zero Overcharging)
                </h3>
                <p>
                  Once a passenger confirms a seat, drivers must honor the exact PKR fare per seat
                  and pickup stop. Demanding extra cash beyond the confirmed booking fare triggers
                  automatic investigation and permanent driver suspension.
                </p>
              </div>
              <div>
                <h3 className="font-display font-bold text-[#0B1220] mb-1">
                  4. Cost-Sharing Purpose &amp; Zero Platform Liability
                </h3>
                <p>
                  RouteMate is intended for personal route cost-sharing. Drivers retain full
                  responsibility for vehicle maintenance, third-party insurance, toll/fuel expenses,
                  and passenger safety inside their vehicle. RouteMate assumes no liability for any
                  incident, fine, damage, or loss during a trip.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500">
            By continuing, you agree to all Passenger, Driver &amp; Zero-Liability provisions.
          </p>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0B1220] hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="min-h-[44px] px-5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{alreadyAccepted ? 'Accepted' : 'I Accept Terms & Conditions'}</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
