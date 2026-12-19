import React, { useCallback, useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  ExternalLink,
  FileText,
  MessageSquareWarning,
  ScanFace,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { PrivateDocumentPreviewModal } from './PrivateDocumentPreviewModal';
import { Complaint, UserProfile } from '../types/routemate';

interface AdminPanelProps {
  onToast: (msg: string) => void;
}

export function AdminPanel({ onToast }: AdminPanelProps) {
  const [applicants, setApplicants] = useState<UserProfile[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{ docId: string; title: string } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await apiFetch('/api/admin/overview');
      const data = (await resp.json()) as {
        driverApplicants?: UserProfile[];
        complaints?: Complaint[];
        error?: string;
      };
      if (!resp.ok) {
        setError(data.error ?? 'Admin access required.');
        return;
      }
      setApplicants(data.driverApplicants ?? []);
      setComplaints(data.complaints ?? []);
    } catch {
      setError('Could not load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleVerifyDriver = async (userId: string, decision: 'approved' | 'rejected') => {
    try {
      const resp = await apiFetch(`/api/admin/drivers/${encodeURIComponent(userId)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const data = (await resp.json()) as { user?: UserProfile; error?: string };
      if (!resp.ok || !data.user) {
        onToast(data.error ?? 'Could not update verification status.');
        return;
      }
      setApplicants((prev) => prev.map((a) => (a.id === userId ? data.user! : a)));
      onToast(
        decision === 'approved'
          ? `${data.user.full_name} approved as Verified Driver.`
          : `${data.user.full_name} marked as Rejected.`
      );
    } catch {
      onToast('Network error updating driver status.');
    }
  };

  const handleComplaintStatus = async (
    complaintId: string,
    status: Complaint['status']
  ) => {
    try {
      const resp = await apiFetch(`/api/admin/complaints/${encodeURIComponent(complaintId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = (await resp.json()) as { complaint?: Complaint; error?: string };
      if (!resp.ok || !data.complaint) {
        onToast(data.error ?? 'Could not update complaint status.');
        return;
      }
      setComplaints((prev) => prev.map((c) => (c.id === complaintId ? data.complaint! : c)));
      onToast(`Ticket ${data.complaint.ticket_code} updated to ${status.replace('_', ' ')}.`);
    } catch {
      onToast('Network error updating complaint.');
    }
  };

  if (loading) {
    return (
      <div className="bg-white border-2 border-slate-200 rounded-3xl p-8 text-center text-sm text-slate-600">
        Loading Trust &amp; Safety Admin console...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border-2 border-red-200 rounded-3xl p-6 text-sm text-red-700 font-semibold">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669] mb-1">
          <ShieldCheck className="w-4 h-4" />
          <span>Server-Protected Admin Console</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-[#06101F]">
          Trust &amp; Safety Operations
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Cross-check private CNIC, Driving License, Vehicle Card &amp; Live Face Selfie before
          approving drivers.
        </p>
      </div>

      {/* Driver Verification Queue */}
      <section className="bg-white border-2 border-slate-200 rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#06101F]">
          Driver 4-Doc KYC Verification Queue ({applicants.length})
        </h2>

        {applicants.length === 0 ? (
          <p className="text-sm text-slate-500">No driver applications yet.</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {applicants.map((applicant) => (
              <div
                key={applicant.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <p className="font-display text-sm font-bold text-[#06101F]">
                      {applicant.full_name}
                    </p>
                    <span
                      className={`text-xs font-bold capitalize ${
                        applicant.driver_verification_status === 'approved'
                          ? 'text-[#059669]'
                          : applicant.driver_verification_status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      · {applicant.driver_verification_status ?? 'pending'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 font-mono">
                    {applicant.phone_whatsapp} · {applicant.car_model} · {applicant.car_color} (
                    {applicant.plate_number})
                  </p>

                  {/* 4 KYC Files with authenticated preview */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
                    {applicant.cnic_doc_id ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            docId: applicant.cnic_doc_id!,
                            title: `${applicant.full_name} — CNIC`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#06101F] hover:text-[#059669] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>CNIC</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-slate-400">
                        {applicant.cnic_verified ? 'CNIC Verified' : 'No CNIC'}
                      </span>
                    )}

                    {applicant.license_doc_id ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            docId: applicant.license_doc_id!,
                            title: `${applicant.full_name} — Driving License`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#06101F] hover:text-[#059669] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>License</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-slate-400">
                        {applicant.license_verified ? 'License Verified' : 'No License'}
                      </span>
                    )}

                    {applicant.vehicle_card_doc_id ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            docId: applicant.vehicle_card_doc_id!,
                            title: `${applicant.full_name} — Vehicle Card`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#06101F] hover:text-[#059669] cursor-pointer"
                      >
                        <Car className="w-3.5 h-3.5" />
                        <span>Vehicle Card</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-slate-400">
                        {applicant.vehicle_card_verified ? 'Vehicle Card Verified' : 'No Card'}
                      </span>
                    )}

                    {applicant.face_selfie_doc_id ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            docId: applicant.face_selfie_doc_id!,
                            title: `${applicant.full_name} — Face Selfie`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#059669] hover:underline cursor-pointer"
                      >
                        <ScanFace className="w-3.5 h-3.5" />
                        <span>Face Selfie</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-slate-400">
                        {applicant.face_verified ? 'Face Verified' : 'No Face Selfie'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleVerifyDriver(applicant.id, 'approved')}
                    className="min-h-[42px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerifyDriver(applicant.id, 'rejected')}
                    className="min-h-[42px] px-4 rounded-xl border-2 border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Complaints Moderation */}
      <section className="bg-white border-2 border-slate-200 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquareWarning className="w-5 h-5 text-amber-600" />
          <h2 className="font-display text-base font-bold text-[#06101F]">
            All Commuter Complaints ({complaints.length})
          </h2>
        </div>

        {complaints.length === 0 ? (
          <p className="text-sm text-slate-500">No complaints filed yet.</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {complaints.map((c) => (
              <div key={c.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#06101F]">
                    {c.ticket_code} · {c.category.replace('_', ' ')}
                  </div>
                  <select
                    value={c.status}
                    onChange={(e) =>
                      handleComplaintStatus(c.id, e.target.value as Complaint['status'])
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border-2 border-slate-200 text-xs font-bold text-[#06101F] bg-white"
                  >
                    <option value="received">Received</option>
                    <option value="under_review">Under Review</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
                <p className="text-xs text-slate-700">{c.description}</p>
                <p className="text-xs text-slate-500 font-mono">
                  Reporter: {c.reporter_name} ({c.reporter_phone})
                  {c.driver_name ? ` · Driver: ${c.driver_name}` : ''}
                  {c.driver_plate ? ` (${c.driver_plate})` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {previewDoc && (
        <PrivateDocumentPreviewModal
          docId={previewDoc.docId}
          title={previewDoc.title}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
