import { syncServerTime } from './time';

const TOKEN_KEY = 'dropvault.token';

export interface Player {
  id: string;
  username: string;
  displayName: string;
}

export type Category = 'currency_pack' | 'skin' | 'bundle';

export interface Offer {
  id: string;
  game: string;
  name: string;
  category: Category;
  priceCents: number;
  opensAt: number;
  stock: number;
  available: number;
  status: 'upcoming' | 'live' | 'sold_out';
}

export interface OfferQuery {
  search?: string;
  game?: string;
  category?: string;
  opensFrom?: number;
  opensTo?: number;
  live?: boolean;
}

export interface ReservationView {
  id: string;
  offerId: string;
  offerName: string;
  quantity: number;
  totalCents: number;
  status: 'active' | 'paid' | 'expired' | 'failed';
  expiresAt: number;
  orderStatus: 'confirmed' | 'refund_required' | null;
}

export interface Purchase {
  id: string;
  offerName: string;
  game: string;
  quantity: number;
  totalCents: number;
  status: 'confirmed' | 'refund_required';
  createdAt: number;
}

export interface Meta {
  games: string[];
  categories: Category[];
  holdMinutes: number;
  serverNow: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// --- Token storage --------------------------------------------------------
// localStorage so the session survives the round trip to the pay page.
// Wrapped because storage can be blocked (private mode, disabled site data).

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let token = readToken();

export function getToken(): string | null {
  return token;
}

export function setToken(value: string | null): void {
  token = value;
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Session then lasts only until reload.
  }
}

let onUnauthorized: (() => void) | null = null;

/** Registers what happens when the server rejects the stored token. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

// --- Requests -------------------------------------------------------------

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const sentToken = token;
  if (sentToken) headers.authorization = `Bearer ${sentToken}`;

  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server');
  }

  const data = (await res.json().catch(() => null)) as
    | (Record<string, unknown> & { serverNow?: number; error?: string; message?: string })
    | null;
  if (typeof data?.serverNow === 'number') syncServerTime(data.serverNow);

  // Only the first rejected request for the current token ends the session;
  // other requests that were in flight with the same token are ignored.
  if (res.status === 401 && sentToken && sentToken === token) {
    setToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error ?? 'HTTP_ERROR',
      data?.message ?? `Request failed (${res.status})`,
    );
  }
  return data as T;
}

// --- Endpoints ------------------------------------------------------------

export const api = {
  login: (username: string, password: string) =>
    apiRequest<{ token: string; player: Player }>('/api/login', {
      method: 'POST',
      body: { username, password },
    }),
  logout: () => apiRequest<void>('/api/logout', { method: 'POST' }),
  me: () => apiRequest<{ player: Player }>('/api/me'),
  meta: () => apiRequest<Meta>('/api/meta'),
  offers: (query: OfferQuery) => {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.game) params.set('game', query.game);
    if (query.category) params.set('category', query.category);
    if (query.opensFrom !== undefined) params.set('opensFrom', String(query.opensFrom));
    if (query.opensTo !== undefined) params.set('opensTo', String(query.opensTo));
    if (query.live) params.set('live', 'true');
    const qs = params.toString();
    return apiRequest<{ offers: Offer[]; serverNow: number }>(`/api/offers${qs ? `?${qs}` : ''}`);
  },
  reserve: (offerId: string, quantity: number) =>
    apiRequest<{ reservation: { id: string; expiresAt: number }; paymentUrl: string }>(
      '/api/reservations',
      { method: 'POST', body: { offerId, quantity } },
    ),
  purchases: () => apiRequest<{ purchases: Purchase[] }>('/api/purchases'),
  reservation: (id: string) =>
    apiRequest<{ reservation: ReservationView }>(`/api/reservations/${encodeURIComponent(id)}`),
};
