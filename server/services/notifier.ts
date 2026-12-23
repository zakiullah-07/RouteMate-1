import crypto from 'crypto';
import type { AppNotification } from '../../src/types/routemate';
import type { Repository } from '../db/repository';
import type { PushService } from './push';
import type { RealtimeHub } from './realtime';

export type NewNotification = Omit<AppNotification, 'id' | 'is_read' | 'created_at'>;

/** Stores in-app notifications, then fans out to push (FCM) and open WebSockets. */
export class Notifier {
  constructor(
    private readonly repo: Repository,
    private readonly push: PushService,
    private readonly realtime: RealtimeHub
  ) {}

  async notify(list: NewNotification[]): Promise<AppNotification[]> {
    const now = Date.now();
    const created: AppNotification[] = list.map((n, i) => ({
      ...n,
      id: `notif-${crypto.randomUUID()}`,
      is_read: false,
      // Preserve ordering within one batch.
      created_at: new Date(now + i).toISOString(),
    }));
    await this.repo.addNotifications(created);
    for (const n of created) {
      this.realtime.sendToUsers([n.user_id], { type: 'notification:new', notification: n });
      void this.push
        .sendToUser(n.user_id, {
          title: n.title,
          body: n.message,
          data: {
            type: n.type,
            notificationId: n.id,
            ...(n.ride_id ? { rideId: n.ride_id } : {}),
            ...(n.booking_id ? { bookingId: n.booking_id } : {}),
          },
        })
        .catch(() => undefined);
    }
    return created;
  }
}
