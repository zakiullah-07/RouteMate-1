import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../context';
import { asyncHandler, badRequest, clientIp, notFound, ok, parse, requireAuth } from '../http/core';
import { toClientUser } from '../views';
import type { Guards } from './middleware';

/** Trust & Safety console. Every route: admin role + two-factor session; every change is audit-logged. */
export function registerAdminRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireAdmin } = guards;

  app.get('/api/admin/overview', requireAdmin, asyncHandler(async (_req, res) => {
    const [complaints, applicants, safetyAlerts] = await Promise.all([
      ctx.repo.listComplaints(),
      ctx.repo.listDriverApplicants(),
      ctx.repo.listSafetyAlerts(50),
    ]);
    ok(res, { complaints, driverApplicants: applicants.map(toClientUser), safetyAlerts });
  }));

  app.post('/api/admin/drivers/:id/verify', requireAdmin, asyncHandler(async (req, res) => {
    const admin = requireAuth(req).user;
    const { decision, reason } = parse(
      z.object({
        decision: z.enum(['approved', 'rejected'], { error: 'Decision must be approved or rejected.' }),
        reason: z.string().trim().max(300).optional(),
      }),
      req.body
    );
    const target = await ctx.repo.getUserById(String(req.params.id));
    if (!target || target.role === 'admin' || target.status !== 'active') throw notFound('Applicant not found.');

    const now = new Date().toISOString();
    let updated;
    if (decision === 'approved') {
      if (!target.cnic_doc_id || !target.license_doc_id || !target.vehicle_card_doc_id || !target.face_selfie_doc_id) {
        throw badRequest('Applicant is missing one of the 4 required KYC files (CNIC, License, Vehicle Card, Face Selfie).', 'DOCUMENTS_MISSING');
      }
      if (!target.car_model || !target.car_color || !target.plate_number) {
        throw badRequest('Applicant has not provided vehicle details.', 'VEHICLE_MISSING');
      }
      updated = await ctx.repo.updateUser(target.id, {
        driver_verification_status: 'approved',
        driver_decided_at: now,
        role: 'driver_and_passenger',
        is_verified: true,
        cnic_verified: true,
        license_verified: true,
        vehicle_card_verified: true,
        face_verified: true,
      });
    } else {
      updated = await ctx.repo.updateUser(target.id, {
        driver_verification_status: 'rejected',
        driver_decided_at: now,
        role: 'passenger',
        is_verified: false,
        cnic_verified: false,
        license_verified: false,
        vehicle_card_verified: false,
        face_verified: false,
      });
    }
    await ctx.repo.addAudit({
      actor_id: admin.id,
      action: `admin.driver_${decision}`,
      target_type: 'user',
      target_id: target.id,
      metadata: reason ? { reason } : {},
      ip: clientIp(req),
    });
    await ctx.notifier.notify([
      {
        user_id: target.id,
        type: 'verification_update',
        title: decision === 'approved' ? 'Driver Verification Approved' : 'Driver Verification Update',
        message:
          decision === 'approved'
            ? 'Your CNIC, License, Vehicle Card, and Face Verification are approved. You can now offer rides on RouteMate.'
            : `Your driver verification request needs updated documents or a clearer face photo.${reason ? ` Reason: ${reason}` : ''} Please check your Profile.`,
      },
    ]);
    ok(res, { user: toClientUser(updated!) });
  }));

  app.patch('/api/admin/complaints/:id', requireAdmin, asyncHandler(async (req, res) => {
    const admin = requireAuth(req).user;
    const { status } = parse(
      z.object({ status: z.enum(['received', 'under_review', 'resolved'], { error: 'Invalid complaint status.' }) }),
      req.body
    );
    const complaint = await ctx.repo.updateComplaintStatus(String(req.params.id), status);
    if (!complaint) throw notFound('Complaint not found.');
    await ctx.repo.addAudit({ actor_id: admin.id, action: 'admin.complaint_status', target_type: 'complaint', target_id: complaint.id, metadata: { status }, ip: clientIp(req) });
    ok(res, { complaint });
  }));

  app.get('/api/admin/safety-alerts', requireAdmin, asyncHandler(async (_req, res) => {
    ok(res, { alerts: await ctx.repo.listSafetyAlerts() });
  }));

  app.post('/api/admin/safety-alerts/:id/resolve', requireAdmin, asyncHandler(async (req, res) => {
    const admin = requireAuth(req).user;
    const alert = await ctx.repo.resolveSafetyAlert(String(req.params.id));
    if (!alert) throw notFound('Alert not found.');
    await ctx.repo.addAudit({ actor_id: admin.id, action: 'admin.sos_resolved', target_type: 'safety_alert', target_id: alert.id, ip: clientIp(req) });
    ok(res, { alert });
  }));

  app.get('/api/admin/audit-log', requireAdmin, asyncHandler(async (_req, res) => {
    ok(res, { entries: await ctx.repo.listAudit() });
  }));
}
