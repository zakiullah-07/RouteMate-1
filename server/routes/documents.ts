import type express from 'express';
import path from 'path';
import { z } from 'zod';
import type { DriverDocKind } from '../../src/types/routemate';
import type { AppContext } from '../context';
import type { UserRecord } from '../domain';
import { asyncHandler, badRequest, clientIp, forbidden, notFound, ok, parse, requireAuth } from '../http/core';
import { newId } from '../security/tokens';
import { enforceRateLimit } from '../services/access';
import { detectMimeByMagicBytes, stripJpegMetadata } from '../services/documents';
import { toClientUser } from '../views';
import { isAdminSession, type Guards } from './middleware';

const MAX_DOC_BYTES = 5 * 1024 * 1024;

const DOC_FIELDS: Record<DriverDocKind, { id: keyof UserRecord; name: keyof UserRecord; verified: keyof UserRecord }> = {
  cnic: { id: 'cnic_doc_id', name: 'cnic_file_name', verified: 'cnic_verified' },
  license: { id: 'license_doc_id', name: 'license_file_name', verified: 'license_verified' },
  vehicle_card: { id: 'vehicle_card_doc_id', name: 'vehicle_card_file_name', verified: 'vehicle_card_verified' },
  face_selfie: { id: 'face_selfie_doc_id', name: 'face_selfie_file_name', verified: 'face_verified' },
};

export function registerDocumentRoutes(app: express.Router, ctx: AppContext, guards: Guards) {
  const { requireUser } = guards;

  // Private driver KYC upload: CNIC, driving licence, vehicle registration card, live selfie.
  app.post('/api/documents/upload', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const body = parse(
      z.object({
        docKind: z.enum(['cnic', 'license', 'vehicle_card', 'face_selfie'], { error: 'Invalid document type.' }),
        fileName: z.string().max(200).optional(),
        dataBase64: z.string().min(1, 'Document file data is required.').max(7_500_000, 'Document must be 5 MB or smaller.'),
      }),
      req.body
    );
    await enforceRateLimit(ctx.repo, `upload:${user.id}`, 20, 60 * 60 * 1000, 'Too many uploads. Please try again later.');

    const raw = body.dataBase64.includes(',') ? body.dataBase64.slice(body.dataBase64.indexOf(',') + 1) : body.dataBase64;
    if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) throw badRequest('Document data is not valid base64.');
    let buffer: Buffer = Buffer.from(raw, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_DOC_BYTES) throw badRequest('Document must be between 1 byte and 5 MB.');

    const mime = detectMimeByMagicBytes(buffer);
    if (!mime) throw badRequest('Only JPG, PNG, WebP, or PDF documents are allowed.', 'UNSUPPORTED_FILE');
    if (body.docKind === 'face_selfie' && mime === 'application/pdf') {
      throw badRequest('Face verification selfie must be a photo (JPG, PNG, or WebP).', 'UNSUPPORTED_FILE');
    }
    if (mime === 'image/jpeg') buffer = stripJpegMetadata(buffer); // drop GPS/EXIF before storing

    const docId = newId('doc');
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime];
    const originalName = path.basename(body.fileName || `${body.docKind}.${ext}`).replace(/[^\w.\- ]/g, '_').slice(0, 100);
    const { storageKey, sha256 } = await ctx.vault.store(docId, buffer);
    await ctx.repo.createDocument({
      id: docId,
      owner_id: user.id,
      doc_kind: body.docKind,
      original_name: originalName,
      mime_type: mime,
      storage_key: storageKey,
      size_bytes: buffer.length,
      sha256,
      encryption_key_id: ctx.vault.keyId,
      created_at: new Date().toISOString(),
    });

    // Replace (and securely delete) the previous file of the same kind.
    const fields = DOC_FIELDS[body.docKind];
    const previousId = user[fields.id] as string | undefined;
    if (previousId) {
      const previous = await ctx.repo.getDocument(previousId);
      if (previous && previous.owner_id === user.id) {
        await ctx.vault.remove(previous.storage_key).catch(() => undefined);
        await ctx.repo.deleteDocument(previous.id);
      }
    }

    const updated = await ctx.repo.updateUser(user.id, {
      [fields.id]: docId,
      [fields.name]: originalName,
      [fields.verified]: false,
      // A new document on an approved driver sends them back to the review queue.
      ...(user.driver_verification_status === 'approved' ? { driver_verification_status: 'pending' as const } : {}),
    });
    ok(res, { docId, user: toClientUser(updated!) }, 201);
  }));

  // Strictly the owner, or an admin with a two-factor session. Admin views are audit-logged.
  app.get('/api/documents/:docId', requireUser, asyncHandler(async (req, res) => {
    const { user } = requireAuth(req);
    const docId = String(req.params.docId);
    const doc = /^doc-[\w-]{1,80}$/.test(docId) ? await ctx.repo.getDocument(docId) : null;
    if (!doc) throw notFound('Document not found.');
    const admin = isAdminSession(ctx, req);
    if (doc.owner_id !== user.id && !admin) {
      throw forbidden('Forbidden: Only the document owner or an admin can view this file.');
    }
    const file = await ctx.vault.read(doc.id, doc.storage_key, doc.sha256);
    if (!file) throw notFound('Document file missing.');
    if (admin && doc.owner_id !== user.id) {
      await ctx.repo.addAudit({
        actor_id: user.id,
        action: 'admin.document_viewed',
        target_type: 'document',
        target_id: doc.id,
        metadata: { owner_id: doc.owner_id, doc_kind: doc.doc_kind },
        ip: clientIp(req),
      });
    }
    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Content-Length', String(file.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
    res.setHeader('Content-Disposition', `inline; filename="${doc.original_name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.end(file);
  }));
}
