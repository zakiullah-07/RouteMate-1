import type http from 'http';
import crypto from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';
import type { AppConfig } from '../config';
import type { Repository } from '../db/repository';
import type { ChatMessageRecord } from '../domain';
import { ApiError } from '../http/core';
import { isAllowedOrigin } from '../http/security';
import { checkChatAccess } from './access';
import type { AuthService } from './auth';

interface SocketState {
  userId?: string;
  sessionId?: string;
  rooms: Set<string>;
  sendTimes: number[];
  alive: boolean;
  /** Messages from one socket are handled strictly in order (auth before join before send). */
  queue: Promise<void>;
}

const MAX_MESSAGES_PER_10S = 20;

/**
 * WebSocket hub (/ws/chat).
 *  - Clients authenticate with {type:'chat:auth', token:<access token>} within 10 s.
 *  - Chat rooms are joined per booking after the same access check as the REST API.
 *  - Trip/location events are delivered only to that ride's participants.
 *  - Sessions are re-checked every minute; revoked sessions are disconnected.
 */
export class RealtimeHub {
  private wss?: WebSocketServer;
  private readonly sockets = new Map<WebSocket, SocketState>();
  private readonly byUser = new Map<string, Set<WebSocket>>();
  private readonly rooms = new Map<string, Set<WebSocket>>();
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly config: AppConfig,
    private readonly repo: Repository,
    private readonly auth: AuthService
  ) {}

  attach(server: http.Server) {
    this.wss = new WebSocketServer({
      server,
      path: '/ws/chat',
      maxPayload: 16 * 1024,
      verifyClient: ({ origin, req }, done) => {
        if (!origin || isAllowedOrigin(this.config, origin, req.headers.host)) done(true);
        else done(false, 403, 'Origin not allowed');
      },
    });
    this.wss.on('connection', (ws) => this.onConnection(ws));

    this.timers.push(
      setInterval(() => {
        for (const [ws, state] of this.sockets) {
          if (!state.alive) {
            ws.terminate();
            continue;
          }
          state.alive = false;
          ws.ping();
        }
      }, 30_000),
      setInterval(() => void this.sweepSessions(), 60_000)
    );
    for (const t of this.timers) t.unref();
  }

  close() {
    for (const t of this.timers) clearInterval(t);
    for (const ws of this.sockets.keys()) ws.terminate();
    this.wss?.close();
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  sendToUsers(userIds: Iterable<string>, payload: unknown) {
    const serialized = JSON.stringify(payload);
    for (const userId of new Set(userIds)) {
      for (const ws of this.byUser.get(userId) ?? []) {
        if (ws.readyState === WebSocket.OPEN) ws.send(serialized);
      }
    }
  }

  broadcastChat(bookingId: string, message: ChatMessageRecord, clientMsgId?: string) {
    const { client_msg_id: _omit, ...publicMessage } = message;
    const serialized = JSON.stringify({ type: 'chat:message', bookingId, message: publicMessage, clientMsgId });
    for (const ws of this.rooms.get(bookingId) ?? []) {
      if (ws.readyState === WebSocket.OPEN) ws.send(serialized);
    }
  }

  /** Removes a user's sockets from a booking room (e.g. booking cancelled). */
  closeRoom(bookingId: string) {
    const room = this.rooms.get(bookingId);
    if (!room) return;
    for (const ws of room) {
      this.sockets.get(ws)?.rooms.delete(bookingId);
      this.send(ws, { type: 'chat:closed', bookingId });
    }
    this.rooms.delete(bookingId);
  }

  disconnectUser(userId: string) {
    for (const ws of this.byUser.get(userId) ?? []) ws.close(4001, 'Session ended');
  }

  private onConnection(ws: WebSocket) {
    const state: SocketState = { rooms: new Set(), sendTimes: [], alive: true, queue: Promise.resolve() };
    this.sockets.set(ws, state);
    const authTimeout = setTimeout(() => {
      if (!state.userId) ws.close(4401, 'Authentication required');
    }, 10_000);
    authTimeout.unref();

    ws.on('pong', () => {
      state.alive = true;
    });
    ws.on('message', (raw) => {
      const text = raw.toString();
      state.queue = state.queue
        .then(() => this.onMessage(ws, state, text))
        .catch((err) => {
          const message = err instanceof ApiError ? err.message : 'Request failed.';
          this.send(ws, { type: 'chat:error', error: message, code: err instanceof ApiError ? err.code : 'ERROR' });
        });
    });
    ws.on('close', () => {
      clearTimeout(authTimeout);
      this.sockets.delete(ws);
      if (state.userId) this.byUser.get(state.userId)?.delete(ws);
      for (const room of state.rooms) this.rooms.get(room)?.delete(ws);
    });
  }

  private async onMessage(ws: WebSocket, state: SocketState, raw: string) {
    let msg: { type?: unknown; token?: unknown; bookingId?: unknown; message?: unknown; clientMsgId?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof msg !== 'object' || msg === null) return;

    if (msg.type === 'chat:auth' || (typeof msg.token === 'string' && !state.userId)) {
      const result = await this.auth.authenticate(typeof msg.token === 'string' ? msg.token : null);
      if (!('ctx' in result)) {
        this.send(ws, { type: 'chat:error', error: 'Authentication required.', code: 'UNAUTHENTICATED' });
        return;
      }
      if (state.userId && state.userId !== result.ctx.user.id) {
        ws.close(4403, 'Cannot switch user on an open socket');
        return;
      }
      state.userId = result.ctx.user.id;
      state.sessionId = result.ctx.session.id;
      let set = this.byUser.get(state.userId);
      if (!set) this.byUser.set(state.userId, (set = new Set()));
      set.add(ws);
      if (msg.type === 'chat:auth') this.send(ws, { type: 'chat:ready', userId: state.userId });
      if (msg.type === 'chat:auth') return;
    }

    if (!state.userId) {
      this.send(ws, { type: 'chat:error', error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (typeof msg.bookingId !== 'string' || msg.bookingId.length > 100) return;
    const bookingId = msg.bookingId;

    if (msg.type === 'chat:join') {
      await checkChatAccess(this.repo, state.userId, bookingId);
      let room = this.rooms.get(bookingId);
      if (!room) this.rooms.set(bookingId, (room = new Set()));
      room.add(ws);
      state.rooms.add(bookingId);
      const history = (await this.repo.listMessages(bookingId)).map(({ client_msg_id: _o, ...m }) => m);
      this.send(ws, { type: 'chat:history', bookingId, messages: history });
      return;
    }

    if (msg.type === 'chat:send') {
      const now = Date.now();
      state.sendTimes = state.sendTimes.filter((t) => now - t < 10_000);
      if (state.sendTimes.length >= MAX_MESSAGES_PER_10S) {
        throw new ApiError(429, 'RATE_LIMITED', 'You are sending messages too quickly.');
      }
      state.sendTimes.push(now);
      const text = typeof msg.message === 'string' ? msg.message.trim() : '';
      if (text.length < 1 || text.length > 800) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Message must be between 1 and 800 characters.');
      }
      const access = await checkChatAccess(this.repo, state.userId, bookingId);
      const user = await this.repo.getUserById(state.userId);
      const clientMsgId =
        typeof msg.clientMsgId === 'string' && /^[\w-]{1,64}$/.test(msg.clientMsgId) ? msg.clientMsgId : undefined;
      const { message } = await this.repo.addMessage({
        id: `msg-${crypto.randomUUID()}`,
        booking_id: bookingId,
        sender_id: state.userId,
        sender_name: user?.full_name ?? 'User',
        sender_role: access.role,
        message: text,
        client_msg_id: clientMsgId,
        created_at: new Date().toISOString(),
      });
      this.broadcastChat(bookingId, message, clientMsgId);
    }
  }

  private async sweepSessions() {
    for (const [ws, state] of this.sockets) {
      if (!state.sessionId) continue;
      try {
        const session = await this.repo.getSession(state.sessionId);
        const user = session ? await this.repo.getUserById(session.user_id) : null;
        if (!session || session.revoked_at || new Date(session.expires_at) <= new Date() || user?.status !== 'active') {
          ws.close(4001, 'Session ended');
        }
      } catch {
        // Database hiccup: try again next sweep.
      }
    }
  }
}
