import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Offer, type OfferQuery } from '../api';
import { serverNow } from '../time';

const POLL_MS = 5000;

interface OffersState {
  offers: Offer[];
  /** True until the first response for the current filters arrives. */
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Loads offers for `query`, refreshes every 5 s (live stock for other
 * players' reservations), and refreshes right when the next upcoming drop
 * opens. Responses for outdated filters are ignored.
 */
export function useOffers(query: OfferQuery): OffersState {
  const key = JSON.stringify(query);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);

  /** Starts a request; state is only set in its callbacks, and only if it is still the latest. */
  const load = useCallback(() => {
    const requestId = ++latestRequest.current;
    const isLatest = () => requestId === latestRequest.current;
    api.offers(JSON.parse(key) as OfferQuery).then(
      (res) => {
        if (!isLatest()) return;
        setOffers(res.offers);
        setError(null);
        setLoadedKey(key);
      },
      (err: unknown) => {
        if (!isLatest()) return;
        setError(err instanceof ApiError ? err.message : 'Could not load offers');
        setLoadedKey(key);
      },
    );
  }, [key]);

  // Fetch now for new filters, then poll while the tab is visible.
  useEffect(() => {
    load();
    const id = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  // Refresh the moment the soonest upcoming drop opens (polling covers the rest).
  const nextOpening = offers
    .filter((o) => o.status === 'upcoming')
    .reduce<number | null>((min, o) => (min === null || o.opensAt < min ? o.opensAt : min), null);
  useEffect(() => {
    if (nextOpening === null) return;
    const delay = nextOpening - serverNow() + 250;
    if (delay > POLL_MS) return;
    const id = setTimeout(load, Math.max(0, delay));
    return () => clearTimeout(id);
  }, [nextOpening, load, offers]);

  return { offers, loading: loadedKey !== key, error, reload: load };
}
