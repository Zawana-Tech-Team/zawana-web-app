import { BADMINTON_ROSTER_CHANGED, badmintonRosterMutation } from './services/badmintonRosterSync';
import { beginRequest, markUncertainRequest } from './pwa/activity';
import { ConnectionError, connectionFailed, connectionSucceeded, checkConnection, networkSnapshot, requestEpoch } from './pwa/network';
import { SESSION_EXPIRED_EVENT } from './services/sessionEvents';
import { BOOKING_CHANGED, bookingMutation } from './services/bookingSync';
import { verifyPackageAccount } from './services/packageReauthentication';
import type { User } from "./types";

import { API_BASE_URL } from './config/runtime';
export { API_BASE_URL };

let token =
  typeof localStorage === "undefined" ? "" : localStorage.getItem("zawana_access_token") || "";

export function setToken(value: string | null) {
  token = value || "";
  if (typeof localStorage !== "undefined") {
    if (token) localStorage.setItem("zawana_access_token", token);
    else localStorage.removeItem("zawana_access_token");
  }
}

export function getToken() {
  return token;
}

let refreshFlight: Promise<void> | null = null;

async function refreshSession() {
  if (!refreshFlight) {
    refreshFlight = (async () => {
      const result = await api<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: '{}'
      });
      setToken(result.accessToken || result.token);
    })().finally(() => { refreshFlight = null; });
  }
  await refreshFlight;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const finish = beginRequest();
  try {
    if (!['GET', 'HEAD'].includes((options.method || 'GET').toUpperCase()) && !networkSnapshot()) {
      // Do not hold a financial/booking action until a future reconnection.
      // Verify health separately; the user must explicitly submit again.
      void checkConnection();
      throw new ConnectionError('Zawana could not reach the server. Check the connection and try again. No action was sent.');
    }
    return await performApi<T>(path, options);
  }
  finally { finish(); }
}

async function networkFetch(url: string, options: RequestInit) {
  const startedAt = requestEpoch();
  try {
    const response = await fetch(url, { ...options, cache: 'no-store' });
    if (response.headers.get('X-Zawana-Transport-Error') === '1') throw new TypeError('The worker could not obtain a network response.');
    if (response.status < 500) connectionSucceeded(startedAt); else connectionFailed();
    return response;
  }
  catch (error) {
    if (!options.signal?.aborted) connectionFailed();
    if (!['GET', 'HEAD'].includes((options.method || 'GET').toUpperCase())) {
      markUncertainRequest();
      throw new ConnectionError('Connection lost. This action may have completed. Check its history before trying again; it will not be resent automatically.', 'CONNECTION_UNCERTAIN');
    }
    if (!options.signal?.aborted) {
      throw new ConnectionError('The connection is unavailable. Reconnect to refresh your data.');
    }
    throw error;
  }
}

async function performApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  const method = options.method || 'GET';
  let paymentRetrySlot = '';
  if (method === 'POST' && /^\/(?:bookings$|store\/orders$|cafe\/orders$|transactions$|badminton\/enrollments(?:\/[^/]+\/renew)?$)/.test(path) && !headers.has('Idempotency-Key')) {
    const bytes = new TextEncoder().encode(`${path}:${String(options.body || '')}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    paymentRetrySlot = 'zawana-payment-retry:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const key = sessionStorage.getItem(paymentRetrySlot) || crypto.randomUUID();
    sessionStorage.setItem(paymentRetrySlot, key);
    headers.set('Idempotency-Key', key);
  }

  if (['POST', 'PATCH', 'DELETE'].includes(method) && /^\/(?:packages\/(?:badminton|gym)|gym\/packages)(?:\/|$)/.test(path)) {
    const challenge = await post<{ id: string }>('/package-security/challenge', { method, path, body: options.body ? JSON.parse(String(options.body)) : undefined });
    const proof = await verifyPackageAccount();
    headers.set('X-Package-Verification', JSON.stringify({ challengeId: challenge.id, ...proof }));
  }
  const sentToken = token;
  const explicitAuthorization = headers.has('Authorization');
  if (sentToken && !explicitAuthorization) headers.set("Authorization", `Bearer ${sentToken}`);
  let response = await networkFetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...options, headers });
  if (response.status === 401 && sentToken && !explicitAuthorization && (!path.startsWith('/auth/') || path === '/auth/me' || path === '/auth/mfa/status')) {
    // Concurrent requests share one rotation; a late 401 uses the already refreshed token.
    if (token === sentToken) {
      try { await refreshSession(); }
      catch(error){if((error as {status?:number}).status===401&&token===sentToken){setToken(null);window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));}throw error;}
    }
    headers.set('Authorization', `Bearer ${token}`);
    response = await networkFetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...options, headers });
  }
  const data = response.status === 204 ? null : await response.json().catch(() => {
    if (!response.ok) return null;
    if (!['GET', 'HEAD'].includes(method.toUpperCase())) {
      markUncertainRequest();
      throw new ConnectionError('The response was interrupted. Check history before trying again; this action will not be resent automatically.', 'CONNECTION_UNCERTAIN');
    }
    throw new ConnectionError('The response could not be read. Refresh the data before continuing.');
  });
  if(response.status===401&&sentToken&&!explicitAuthorization&&headers.get('Authorization')===`Bearer ${token}`&&!path.startsWith('/auth/')){setToken(null);window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));}
  if (!response.ok) {
    const requestId = data?.requestId || response.headers.get('X-Request-Id');
    const message = data?.message || `Request failed (${response.status})`;
    const error = new Error(
      requestId ? `${message} (Reference: ${requestId})` : message
    ) as Error & { status?: number; details?: any; code?: string; requestId?: string };
    error.status = response.status;
    error.details = data;
    error.code = data?.code;
    error.requestId = requestId || undefined;
    throw error;
  }
  if (typeof window !== 'undefined' && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && !path.startsWith('/notifications')) {
    window.dispatchEvent(new Event('zawana-notifications-refresh'));
  }
  if (typeof window !== 'undefined' && method !== 'GET' && /^\/(?:holidays|rescheduling|payments|staff\/court-desk|store\/orders|cafe\/orders|gym\/enrollments|badminton\/(?:enrollments|package-purchases|beneficiaries\/checkout)|member\/(?:badminton-packages|badminton-enrollments|private-courses))/.test(path)) window.dispatchEvent(new Event('zawana-payments-refresh'));
  if (typeof window !== 'undefined' && method !== 'GET' && /^\/(?:bookings|court-booking|courts|court-blocks)/.test(path)) window.dispatchEvent(new Event('zawana-payments-refresh'));
  if (typeof window !== 'undefined' && bookingMutation(path, method)) window.dispatchEvent(new Event(BOOKING_CHANGED));
  if (typeof window !== 'undefined' && badmintonRosterMutation(path, method)) window.dispatchEvent(new Event(BADMINTON_ROSTER_CHANGED));
  if (paymentRetrySlot) sessionStorage.removeItem(paymentRetrySlot);
  return data as T;
}

export const get = <T,>(path: string) => api<T>(path);
export const post = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });
export const patch = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export const put = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "PUT", body: JSON.stringify(body) });
export const del = (path: string, body?: unknown) =>
  api<void>(path, {
    method: "DELETE",
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

export type AuthResponse = { user: User; accessToken: string; token: string };
