/**
 * Client for the RouteMate backend.
 *
 * - The access token lives only in memory (never localStorage).
 * - On the web the refresh token is an HttpOnly cookie the page cannot read.
 *   In the native (Capacitor) app it is kept by a secure store registered via
 *   `setRefreshTokenStore`, and sent in the request body.
 * - The backend wraps every JSON reply as { ok: true, data } or
 *   { ok: false, error, code }. apiFetch unwraps it so the screens keep
 *   reading `data.user`, `data.error`, etc. exactly as before.
 * - When the access token expires (401 TOKEN_EXPIRED) apiFetch refreshes the
 *   session once and retries the request.
 */

let memorySessionToken: string | null = null;

export interface RefreshTokenStore {
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

let refreshStore: RefreshTokenStore | null = null;

/** Register a secure token store (e.g. Capacitor Secure Storage) in the native app. */
export function setRefreshTokenStore(store: RefreshTokenStore | null) {
  refreshStore = store;
}

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export function apiUrl(path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${API_BASE}${path}`;
}

/** WebSocket URL for realtime chat and trip events. */
export function getWsUrl(): string {
  if (API_BASE) return `${API_BASE.replace(/^http/i, 'ws')}/ws/chat`;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/chat`;
}

export function setSessionToken(token: string | null) {
  memorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

function baseHeaders(init: RequestInit): Headers {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) headers.set('X-Requested-With', 'XMLHttpRequest');
  if (refreshStore && !headers.has('X-Client-Platform')) headers.set('X-Client-Platform', 'mobile');
  return headers;
}

async function rawFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = baseHeaders(init);
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const target = typeof input === 'string' ? apiUrl(input) : input;
  return fetch(target, { ...init, credentials: 'include', headers });
}

/** Turns the backend envelope back into the plain shape the screens expect. */
async function unwrapEnvelope(resp: Response): Promise<Response> {
  const type = resp.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return resp;
  let parsed: any;
  try {
    parsed = await resp.clone().json();
  } catch {
    return resp;
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.ok !== 'boolean') return resp;
  const body = parsed.ok
    ? parsed.data ?? {}
    : { error: parsed.error, code: parsed.code, details: parsed.details, requestId: parsed.requestId };
  return new Response(JSON.stringify(body), {
    status: resp.status,
    statusText: resp.statusText,
    headers: resp.headers,
  });
}

let refreshInFlight: Promise<boolean> | null = null;

/** Refreshes the session once, even if many requests hit an expired token together. */
export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      let outcome = await refreshOnce();
      // Another tab refreshed with the same cookie a moment ago: the cookie jar now holds the
      // new token, so wait briefly and try once more instead of signing out.
      if (outcome === 'race') {
        await new Promise((r) => setTimeout(r, 400));
        outcome = await refreshOnce();
      }
      return outcome === true;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function refreshOnce(): Promise<boolean | 'race'> {
  try {
    const body = refreshStore ? JSON.stringify({ refreshToken: await refreshStore.get() }) : undefined;
    const resp = await fetch(apiUrl('/api/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      headers: (() => {
        const h = baseHeaders({});
        if (body) h.set('Content-Type', 'application/json');
        return h;
      })(),
      body,
    });
    const payload = await resp.json().catch(() => null);
    if (payload?.code === 'REFRESH_RACE') return 'race';
    if (!resp.ok || !payload?.ok) {
      setSessionToken(null);
      if (refreshStore && resp.status === 401) await refreshStore.set(null);
      return false;
    }
    setSessionToken(payload.data.sessionToken ?? null);
    if (refreshStore && payload.data.refreshToken) await refreshStore.set(payload.data.refreshToken);
    return Boolean(payload.data.sessionToken);
  } catch {
    return false;
  }
}

/** Native app start-up: swaps the stored refresh token for a fresh session. No-op on the web. */
export async function restoreNativeSession(): Promise<void> {
  if (!refreshStore || memorySessionToken) return;
  if (await refreshStore.get()) await refreshSession();
}

/** Clears the native refresh token on sign-out. No-op on the web (the server clears the cookie). */
export async function forgetRefreshToken(): Promise<void> {
  if (refreshStore) await refreshStore.set(null);
}

/** Saves the refresh token from a login/register reply in the native app. */
export async function rememberRefreshToken(data: { refreshToken?: string } | null | undefined) {
  if (refreshStore && data?.refreshToken) await refreshStore.set(data.refreshToken);
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  let resp = await rawFetch(input, init);
  if (resp.status === 401 && memorySessionToken) {
    const code = await resp
      .clone()
      .json()
      .then((b: any) => b?.code)
      .catch(() => undefined);
    if (code === 'TOKEN_EXPIRED' && (await refreshSession())) {
      resp = await rawFetch(input, init);
    }
  }
  return unwrapEnvelope(resp);
}

export async function fetchPrivateDocumentBlobUrl(docId: string): Promise<string> {
  const resp = await apiFetch(`/api/documents/${encodeURIComponent(docId)}`);
  if (!resp.ok) {
    let msg = 'Could not load private document.';
    try {
      const data = (await resp.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(msg);
  }
  const blob = await resp.blob();
  return URL.createObjectURL(blob);
}
