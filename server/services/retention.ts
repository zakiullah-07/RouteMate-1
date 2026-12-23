import type { AppContext } from '../context';
import type { UserRecord } from '../domain';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export interface RetentionSummary {
  accountsPurged: number;
  rejectedDocumentSetsDeleted: number;
  inactiveDriverDocumentSetsDeleted: number;
  locationsCleared: number;
}

/** Deletes a user's KYC files from storage and the database, and clears the links on their profile. */
export async function deleteUserDocuments(ctx: AppContext, user: UserRecord): Promise<number> {
  const docs = await ctx.repo.listDocumentsByOwner(user.id);
  for (const doc of docs) {
    await ctx.vault.remove(doc.storage_key);
    await ctx.repo.deleteDocument(doc.id);
  }
  await ctx.repo.updateUser(user.id, {
    cnic_doc_id: null,
    license_doc_id: null,
    vehicle_card_doc_id: null,
    face_selfie_doc_id: null,
    cnic_file_name: null,
    license_file_name: null,
    vehicle_card_file_name: null,
    face_selfie_file_name: null,
  });
  return docs.length;
}

/**
 * Agreed data-retention rules (requirements §7), all configurable via env:
 *  - deleted accounts: personal data purged after 30 days
 *  - rejected driver applications: documents deleted 30 days after the decision
 *  - approved drivers: documents kept while active + 1 year, then deleted (driver must re-verify)
 *  - live GPS: cleared 24 h after the trip ends, unless an SOS was raised on that ride
 *  - expired OTPs, rate-limit windows and old sessions are removed
 */
export async function runRetention(ctx: AppContext, now = new Date()): Promise<RetentionSummary> {
  const r = ctx.config.retention;
  const summary: RetentionSummary = {
    accountsPurged: 0,
    rejectedDocumentSetsDeleted: 0,
    inactiveDriverDocumentSetsDeleted: 0,
    locationsCleared: 0,
  };

  for (const user of await ctx.repo.listUsersPendingPurge(new Date(now.getTime() - r.deletedAccountDays * DAY))) {
    await deleteUserDocuments(ctx, user);
    await ctx.repo.anonymiseUser(user.id);
    await ctx.repo.addAudit({ action: 'retention.account_purged', target_type: 'user', target_id: user.id });
    summary.accountsPurged += 1;
  }

  for (const user of await ctx.repo.listRejectedApplicantsWithDocuments(
    new Date(now.getTime() - r.rejectedDocumentsDays * DAY)
  )) {
    await deleteUserDocuments(ctx, user);
    await ctx.repo.addAudit({ action: 'retention.rejected_documents_deleted', target_type: 'user', target_id: user.id });
    summary.rejectedDocumentSetsDeleted += 1;
  }

  for (const user of await ctx.repo.listInactiveDriversWithDocuments(
    new Date(now.getTime() - r.approvedDocumentsAfterInactiveDays * DAY)
  )) {
    await deleteUserDocuments(ctx, user);
    await ctx.repo.updateUser(user.id, {
      role: 'passenger',
      is_verified: false,
      driver_verification_status: 'none',
      cnic_verified: false,
      license_verified: false,
      vehicle_card_verified: false,
      face_verified: false,
    });
    await ctx.repo.addAudit({ action: 'retention.inactive_driver_documents_deleted', target_type: 'user', target_id: user.id });
    summary.inactiveDriverDocumentSetsDeleted += 1;
  }

  for (const rideId of await ctx.repo.listRidesWithStaleLocation(new Date(now.getTime() - r.liveLocationHours * HOUR))) {
    await ctx.repo.updateRide(rideId, { live_driver_location: null });
    summary.locationsCleared += 1;
  }

  await ctx.repo.deleteExpiredOtps(now);
  await ctx.repo.deleteExpiredRateLimits(now);
  await ctx.repo.deleteStaleSessions(new Date(now.getTime() - 7 * DAY));
  return summary;
}

export function scheduleRetention(ctx: AppContext): () => void {
  const run = () =>
    runRetention(ctx)
      .then((s) => {
        if (Object.values(s).some((n) => n > 0)) console.log(JSON.stringify({ level: 'info', msg: 'retention', ...s }));
      })
      .catch((err) => console.error(`[retention] failed: ${(err as Error).message}`));
  const first = setTimeout(run, 30_000);
  const timer = setInterval(run, HOUR);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
