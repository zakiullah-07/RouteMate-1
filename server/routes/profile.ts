import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../context';
import type { UserRecord } from '../domain';
import { asyncHandler, badRequest, ok, parse, requireAuth } from '../http/core';
import { enforceRateLimit } from '../services/access';
import { normalisePakistaniPhone } from '../services/auth';
import { toClientUser, toPublicDriver } from '../views';
import type { Guards } from './middleware';

export function registerProfileRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  app.get('/api/notifications', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    ok(res, { notifications: await ctx.repo.listNotifications(user.id) });
  }));

  app.post('/api/notifications/read', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const { id } = parse(z.object({ id: z.string().max(100).optional() }), req.body);
    await ctx.repo.markNotificationsRead(user.id, id);
    ok(res, { success: true });
  }));

  app.patch('/api/profile', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const body = parse(
      z.object({
        full_name: z.string().trim().max(80).optional(),
        org_badge: z.string().trim().max(40).optional(),
        avatar_url: z
          .string()
          .max(400_000, 'Profile photo is too large (max ~300 KB).')
          .regex(/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/, 'Profile photo must be a PNG, JPEG or WebP image.')
          .optional(),
        car_model: z.string().trim().max(60).optional(),
        car_color: z.string().trim().max(30).optional(),
        plate_number: z.string().trim().max(16).optional(),
        emergency_contact_name: z.string().trim().max(80).optional(),
        emergency_contact_phone: z.string().trim().max(24).optional(),
      }),
      req.body
    );

    const patch: Partial<Record<keyof UserRecord, unknown>> = {};
    if (body.full_name !== undefined && body.full_name.length >= 3) patch.full_name = body.full_name;
    if (body.org_badge !== undefined) patch.org_badge = body.org_badge || null;
    if (body.avatar_url !== undefined) patch.avatar_url = body.avatar_url;
    if (body.emergency_contact_name !== undefined) patch.emergency_contact_name = body.emergency_contact_name || null;
    if (body.emergency_contact_phone !== undefined) {
      if (!body.emergency_contact_phone) {
        patch.emergency_contact_phone = null;
      } else {
        const phone = normalisePakistaniPhone(body.emergency_contact_phone);
        if (!phone) throw badRequest('Emergency contact must be a valid Pakistani mobile number.', 'INVALID_PHONE');
        if (phone.e164 === user.phone_e164) throw badRequest('Emergency contact must be someone else’s number.');
        patch.emergency_contact_phone = phone.display;
      }
    }

    if (user.role === 'driver_and_passenger') {
      const vehicleChanged =
        (body.car_model && body.car_model !== user.car_model) ||
        (body.car_color && body.car_color !== user.car_color) ||
        (body.plate_number && body.plate_number.toUpperCase() !== user.plate_number);
      if (body.car_model) patch.car_model = body.car_model;
      if (body.car_color) patch.car_color = body.car_color;
      if (body.plate_number) patch.plate_number = body.plate_number.toUpperCase();
      if (vehicleChanged) {
        // A different vehicle must be re-checked against its registration card.
        patch.vehicle_card_verified = false;
        patch.driver_verification_status = 'pending';
      }
    }

    const updated = await ctx.repo.updateUser(user.id, patch as Partial<UserRecord>);
    ok(res, { user: toClientUser(updated!), publicDriver: toPublicDriver(updated!) });
  }));

  // Submit driver verification (all 4 KYC files + vehicle details are mandatory).
  app.post('/api/profile/driver-application', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    if (user.role === 'admin') throw badRequest('Admin accounts cannot apply as drivers.');
    const body = parse(
      z.object({
        car_model: z.string().trim().min(1, 'Car Model, Car Color, and Number Plate are required for driver verification.').max(60),
        car_color: z.string().trim().min(1, 'Car Model, Car Color, and Number Plate are required for driver verification.').max(30),
        plate_number: z.string().trim().min(1, 'Car Model, Car Color, and Number Plate are required for driver verification.').max(16),
      }),
      req.body
    );
    if (!user.cnic_doc_id || !user.license_doc_id || !user.vehicle_card_doc_id || !user.face_selfie_doc_id) {
      throw badRequest(
        'All 4 security documents are mandatory: CNIC, Driving License, Vehicle Registration Card, and Live Face Verification Selfie.',
        'DOCUMENTS_MISSING'
      );
    }
    const updated = await ctx.repo.updateUser(user.id, {
      car_model: body.car_model,
      car_color: body.car_color,
      plate_number: body.plate_number.toUpperCase(),
      driver_verification_status: 'pending',
    });
    ok(res, { user: toClientUser(updated!) });
  }));

  app.post('/api/complaints', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const body = parse(
      z.object({
        ride_id: z.string().max(100).optional(),
        driver_name: z.string().trim().max(80).optional(),
        driver_plate: z.string().trim().max(20).optional(),
        route_summary: z.string().trim().max(120).optional(),
        category: z.enum(['fare_overcharge', 'driver_behavior', 'route_issue', 'safety_concern', 'other']).catch('other'),
        description: z.string().trim().min(10, 'Complaint description must be at least 10 characters.').max(1500),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `complaint:${user.id}`, 10, 24 * 60 * 60 * 1000, 'Daily complaint limit reached. Please contact support directly.');
    const complaint = {
      id: `cmp-${crypto.randomUUID()}`,
      ticket_code: `RM-CMP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      reporter_id: user.id,
      reporter_name: user.full_name,
      reporter_phone: user.phone_whatsapp,
      ride_id: body.ride_id,
      driver_name: body.driver_name,
      driver_plate: body.driver_plate?.toUpperCase(),
      route_summary: body.route_summary,
      category: body.category,
      description: body.description,
      status: 'received' as const,
      created_at: new Date().toISOString(),
    };
    await ctx.repo.createComplaint(complaint);
    const [notification] = await ctx.notifier.notify([
      {
        user_id: user.id,
        ride_id: complaint.ride_id,
        type: 'complaint_received',
        title: `Complaint Logged · ${complaint.ticket_code}`,
        message: 'Your complaint has been sent directly to the RouteMate Trust & Safety team.',
      },
    ]);
    ok(res, { success: true, complaint, notification }, 201);
  }));

  app.get('/api/complaints/my', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    ok(res, { complaints: await ctx.repo.listComplaintsByReporter(user.id) });
  }));
}
