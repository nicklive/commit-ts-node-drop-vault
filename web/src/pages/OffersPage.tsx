import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Grid, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import dayjs from 'dayjs';
import { api, ApiError, type Offer, type OfferQuery } from '../api';
import { useAuth } from '../auth';
import { OfferCard } from '../components/OfferCard';
import { OfferCardSkeleton } from '../components/OfferCardSkeleton';
import { EMPTY_FILTERS, OfferFilters, type FilterValues } from '../components/OfferFilters';
import { ReservationPanel } from '../components/ReservationPanel';
import { useCurrentReservation } from '../hooks/useCurrentReservation';
import { useOffers } from '../hooks/useOffers';
import { useServerNow } from '../time';

interface OffersPageProps {
  onLoginClick: () => void;
  onShowPurchases: () => void;
}

/** Turns form values into API query params (date range → local day bounds). */
function toQuery(f: FilterValues, search: string): OfferQuery {
  const [from, to] = f.range;
  return {
    search: search.trim() || undefined,
    game: f.game ?? undefined,
    category: f.category ?? undefined,
    // Applied once the range is complete; a half-picked range filters nothing yet.
    opensFrom: from && to ? dayjs(from).startOf('day').valueOf() : undefined,
    opensTo: from && to ? dayjs(to).endOf('day').valueOf() : undefined,
    live: f.liveOnly || undefined,
  };
}

export function OffersPage({ onLoginClick, onShowPurchases }: OffersPageProps) {
  const { player } = useAuth();
  const [filters, setFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [debouncedSearch] = useDebouncedValue(filters.search, 300);
  const query = useMemo(() => toQuery(filters, debouncedSearch), [filters, debouncedSearch]);
  const { offers, loading, error, reload } = useOffers(query);
  const now = useServerNow();
  const current = useCurrentReservation(player?.id ?? null);
  const [reservingId, setReservingId] = useState<string | null>(null);

  const [games, setGames] = useState<string[]>([]);
  const [holdMs, setHoldMs] = useState<number | null>(null);
  useEffect(() => {
    api.meta().then(
      (m) => {
        setGames(m.games);
        setHoldMs(m.holdMinutes * 60_000);
      },
      () => undefined,
    );
  }, []);

  // A hold ending or a payment changes stock: refresh the list.
  const reservationStatus = current.reservation?.status;
  useEffect(() => {
    if (reservationStatus && reservationStatus !== 'active') reload();
  }, [reservationStatus, reload]);

  async function handleReserve(offer: Offer, quantity: number) {
    setReservingId(offer.id);
    try {
      await current.reserve(offer.id, quantity);
      notifications.show({
        color: 'teal',
        message: `Holding ${quantity} × ${offer.name}. Pay before the timer runs out.`,
      });
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not reserve',
        message: err instanceof ApiError ? err.message : 'Something went wrong',
      });
    } finally {
      setReservingId(null);
      reload();
    }
  }

  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: 8, lg: 9 }} order={{ base: 2, md: 1 }}>
        <Stack>
          <OfferFilters value={filters} onChange={setFilters} games={games} />

          {error && (
            <Alert color="red" variant="light" title="Could not load offers">
              {error}
            </Alert>
          )}

          {loading && offers.length === 0 ? (
            <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }}>
              {Array.from({ length: 6 }, (_, i) => (
                <OfferCardSkeleton key={i} />
              ))}
            </SimpleGrid>
          ) : offers.length === 0 ? (
            <Stack align="center" py="xl" gap="xs">
              <Text c="dimmed">No offers match these filters.</Text>
              <Button variant="light" onClick={() => setFilters(EMPTY_FILTERS)}>
                Clear filters
              </Button>
            </Stack>
          ) : (
            <>
              <Group justify="space-between">
                <Text size="sm" c="dimmed">
                  {offers.length} offer{offers.length === 1 ? '' : 's'}
                  {loading ? ' · updating…' : ''}
                </Text>
                <Text size="xs" c="dimmed">
                  Stock refreshes every 5 seconds
                </Text>
              </Group>
              <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }}>
                {offers.map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    now={now}
                    loggedIn={player !== null}
                    blockedReason={current.hasActiveHold ? 'Finish your current hold first' : undefined}
                    reserving={reservingId === offer.id}
                    onReserve={handleReserve}
                    onLoginClick={onLoginClick}
                  />
                ))}
              </SimpleGrid>
            </>
          )}
        </Stack>
      </Grid.Col>

      {/* On narrow screens the reservation shows above the list, where it is seen. */}
      <Grid.Col span={{ base: 12, md: 4, lg: 3 }} order={{ base: 1, md: 2 }}>
        <Box pos="sticky" top={80}>
          <ReservationPanel
            reservation={current.reservation}
            loading={current.loading}
            awaitingPayment={current.awaitingPayment}
            holdMs={holdMs}
            now={now}
            onPay={current.pay}
            onDismiss={current.dismiss}
            onShowPurchases={onShowPurchases}
          />
        </Box>
      </Grid.Col>
    </Grid>
  );
}
