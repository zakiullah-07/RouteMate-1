import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Phone, Send, ShieldCheck, X } from 'lucide-react';
import { apiFetch, getSessionToken } from '../lib/api';
import { Booking, BookingChatMessage, Ride } from '../types/routemate';

interface BookingChatModalProps {
  booking: Booking;
  ride: Ride;
  currentUserId: string;
  counterpartName: string;
  counterpartPhone?: string;
  counterpartRoleLabel: 'Driver' | 'Passenger';
  onClose: () => void;
}

export function BookingChatModal({
  booking,
  ride,
  currentUserId,
  counterpartName,
  counterpartPhone,
  counterpartRoleLabel,
  onClose,
}: BookingChatModalProps) {
  const [messages, setMessages] = useState<BookingChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [revealedPhone, setRevealedPhone] = useState(counterpartPhone || '');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const resp = await apiFetch(`/api/bookings/${encodeURIComponent(booking.id)}/messages`);
        const data = (await resp.json()) as {
          messages?: BookingChatMessage[];
          counterpartPhone?: string;
          error?: string;
        };
        if (!active) return;
        if (!resp.ok) {
          setError(data.error ?? 'Could not load booking chat.');
        } else {
          setMessages(data.messages ?? []);
          if (data.counterpartPhone) setRevealedPhone(data.counterpartPhone);
        }
      } catch {
        if (active) setError('Network error loading chat.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/chat`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!active) return;
      setWsConnected(true);
      const token = getSessionToken();
      if (token) {
        ws.send(JSON.stringify({ type: 'chat:auth', token }));
      }
      ws.send(
        JSON.stringify({
          type: 'chat:join',
          bookingId: booking.id,
          ...(token ? { token } : {}),
        })
      );
    };

    ws.onmessage = (evt) => {
      if (!active) return;
      try {
        const payload = JSON.parse(evt.data as string) as {
          type?: string;
          bookingId?: string;
          messages?: BookingChatMessage[];
          message?: BookingChatMessage;
          error?: string;
        };
        if (payload.type === 'chat:history' && payload.bookingId === booking.id && payload.messages) {
          setMessages(payload.messages);
        } else if (
          payload.type === 'chat:message' &&
          payload.bookingId === booking.id &&
          payload.message
        ) {
          setMessages((prev) =>
            prev.some((m) => m.id === payload.message!.id) ? prev : [...prev, payload.message!]
          );
        } else if (payload.type === 'chat:error' && payload.error) {
          setError(payload.error);
        }
      } catch {
        // Ignore non-JSON frame
      }
    };

    ws.onclose = () => {
      if (active) setWsConnected(false);
    };

    return () => {
      active = false;
      ws.close();
    };
  }, [booking.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setError('');
    const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const token = getSessionToken();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      setDraft('');
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:send',
          bookingId: booking.id,
          message: text,
          clientMsgId,
          ...(token ? { token } : {}),
        })
      );
      return;
    }

    setSending(true);
    try {
      const resp = await apiFetch(`/api/bookings/${encodeURIComponent(booking.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, clientMsgId }),
      });
      const data = (await resp.json()) as { message?: BookingChatMessage; error?: string };
      if (!resp.ok || !data.message) {
        setError(data.error ?? 'Could not send message.');
        return;
      }
      setDraft('');
      setMessages((prev) =>
        prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]
      );
    } catch {
      setError('Network error sending message.');
    } finally {
      setSending(false);
    }
  };

  const handleCopyPhone = () => {
    if (!revealedPhone) return;
    navigator.clipboard?.writeText(revealedPhone).catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#06101F]/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-chat-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 h-[90dvh] sm:h-[620px] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Mobile grabber */}
        <div className="sm:hidden pt-2.5 pb-1 bg-[#06101F] flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/30" />
        </div>

        {/* Saturated Obsidian Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#06101F] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 id="booking-chat-title" className="font-display text-base font-bold truncate">
                {counterpartName}
              </h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#059669] text-white">
                {counterpartRoleLabel}
              </span>
            </div>
            <p className="text-xs text-emerald-200/85 truncate mt-0.5">
              {ride.start_location} → {ride.destination} · {booking.pickup_stop}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close in-app chat"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mutual Revealed Phone Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-emerald-100/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-emerald-950 font-semibold">
            <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0" />
            <span>
              Contact: <strong className="font-mono">{revealedPhone || 'Unlocked'}</strong>
            </span>
          </div>
          {revealedPhone && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPhone}
                className="min-h-[34px] px-2.5 rounded-lg bg-white border border-emerald-300 text-emerald-950 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedPhone ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedPhone ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href={`tel:${revealedPhone.replace(/\s+/g, '')}`}
                className="min-h-[34px] px-3 rounded-lg bg-[#059669] hover:bg-[#047857] text-white font-bold inline-flex items-center gap-1"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call</span>
              </a>
            </div>
          )}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#EEF3F7]">
          {loading ? (
            <div className="text-center text-xs font-semibold text-slate-600 py-8">
              Loading live chat...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-8 space-y-1">
              <p className="text-sm font-bold text-[#06101F]">Seat Confirmed — Say Salam!</p>
              <p className="text-xs text-slate-600">
                Coordinate exact pickup point and timing directly inside RouteMate.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender_id === currentUserId;
              const timeStr = new Date(msg.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[84%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-xs ${
                      isMine
                        ? 'bg-[#059669] text-white rounded-br-sm'
                        : 'bg-white border border-slate-200 text-[#06101F] rounded-bl-sm'
                    }`}
                  >
                    <p>{msg.message}</p>
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-slate-500 font-mono tabular-nums">
                    {isMine ? 'You' : msg.sender_name} · {timeStr}
                  </span>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Mobile-friendly Composer (16px font prevents iOS zoom) */}
        <form
          onSubmit={handleSend}
          className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          {error && <p className="text-xs text-red-700 font-semibold">{error}</p>}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder={
                wsConnected
                  ? `Message ${counterpartName} (live)...`
                  : `Message ${counterpartName}...`
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={800}
              className="flex-1 min-h-[46px] px-4 rounded-xl border-2 border-slate-200 focus:border-[#059669] text-base sm:text-sm text-[#06101F] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="min-h-[46px] min-w-[46px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white flex items-center justify-center gap-1.5 text-sm font-bold cursor-pointer shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
