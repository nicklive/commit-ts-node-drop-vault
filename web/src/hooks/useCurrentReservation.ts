import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type ReservationView } from '../api';
import { serverNow } from '../time';

const STORAGE_KEY = 'dropvault.reservation';

interface StoredReservation {
  id: string;
  paymentUrl: string;
  /** Who made it; another player logging in on this browser does not see it. */
  playerId: string | null;
}

function readStored(): StoredReservation | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredReservation) : null;
  } catch {
    return null;
  }
}

function writeStored(value: StoredReservation | null): void {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage the reservation is still tracked until reload.
  }
}

/** The provider sends the browser back to `/?reservation=<id>`. Read once at startup. */
function readReturnedId(): string | null {
  return new URLSearchParams(window.location.search).get('reservation');
}

function initialStored(): StoredReservation | null {
  const stored = readStored();
  const returnedId = readReturnedId();
  if (returnedId && stored?.id !== returnedId) {
    // Storage was lost (or another tab): adopt the id from the return URL.
    return { id: returnedId, paymentUrl: '', playerId: null };
  }
  return stored;
}

export const isFinal = (r: ReservationView) => r.status !== 'active';

/**
 * Tracks the player's current reservation across the round trip to the pay
 * page. Status always comes from the server: returning from the provider only
 * switches the panel to "waiting for confirmation" and makes it poll faster;
 * the purchase counts as confirmed only once the server says so (i.e. after
 * the webhook).
 */
export function useCurrentReservation(playerId: string | null) {
  const [stored, setStored] = useState<StoredReservation | null>(initialStored);
  const [awaitingPayment, setAwaitingPayment] = useState(() => readReturnedId() !== null);
  const [view, setView] = useState<ReservationView | null>(null);

  // Drop the ?reservation= param so a reload does not look like a new return.
  useEffect(() => {
    if (readReturnedId()) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const clear = useCallback(() => {
    writeStored(null);
    setStored(null);
    setView(null);
    setAwaitingPayment(false);
  }, []);

  const visible =
    stored && playerId && (stored.playerId === null || stored.playerId === playerId) ? stored : null;
  const id = visible?.id ?? null;

  // Poll the reservation until it reaches a final state. Faster while waiting
  // for the webhook, and once right after the hold deadline.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      api.reservation(id).then(
        ({ reservation }) => {
          if (cancelled) return;
          setView(reservation);
          if (isFinal(reservation)) {
            setAwaitingPayment(false);
            return;
          }
          const pollMs = awaitingPayment ? 1000 : 3000;
          const untilExpiry = reservation.expiresAt - serverNow() + 300;
          timer = setTimeout(tick, Math.max(200, Math.min(pollMs, untilExpiry)));
        },
        (err: unknown) => {
          if (cancelled) return;
          // 404: not this player's (or gone). Forget it.
          if (err instanceof ApiError && (err.status === 404 || err.status === 401)) {
            clear();
            return;
          }
          timer = setTimeout(tick, 3000);
        },
      );
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, awaitingPayment, clear]);

  const reserve = useCallback(
    async (offerId: string, quantity: number) => {
      const res = await api.reserve(offerId, quantity);
      const next = { id: res.reservation.id, paymentUrl: res.paymentUrl, playerId };
      writeStored(next);
      setStored(next);
      setView(null);
      setAwaitingPayment(false);
    },
    [playerId],
  );

  const pay = useCallback(() => {
    if (!visible || !view) return;
    const url =
      visible.paymentUrl ||
      `/provider/pay/${view.id}?amount=${view.totalCents}` +
        `&return=${encodeURIComponent(`/?reservation=${view.id}`)}`;
    window.location.assign(url);
  }, [visible, view]);

  const reservation = view && view.id === id ? view : null;
  return {
    reservation,
    /** A reservation is tracked but its first status has not arrived yet. */
    loading: id !== null && reservation === null,
    awaitingPayment: awaitingPayment && reservation !== null && !isFinal(reservation),
    hasActiveHold: reservation?.status === 'active',
    reserve,
    pay,
    dismiss: clear,
  };
}
