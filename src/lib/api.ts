let memorySessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  memorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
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
