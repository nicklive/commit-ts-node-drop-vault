import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Grid, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import dayjs from 'dayjs';
import { api, type Offer, type OfferQuery } from '../api';
import { useAuth } from '../auth';
import { OfferCard } from '../components/OfferCard';
import { OfferCardSkeleton } from '../components/OfferCardSkeleton';
import { EMPTY_FILTERS, OfferFilters, type FilterValues } from '../components/OfferFilters';
import { ReservationPanel } from '../components/ReservationPanel';
import { useOffers } from '../hooks/useOffers';
import { useServerNow } from '../time';

interface OffersPageProps {
  onLoginClick: () => void;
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

export function OffersPage({ onLoginClick }: OffersPageProps) {
  const { player } = useAuth();
  const [filters, setFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [debouncedSearch] = useDebouncedValue(filters.search, 300);
  const query = useMemo(() => toQuery(filters, debouncedSearch), [filters, debouncedSearch]);
  const { offers, loading, error } = useOffers(query);
  const now = useServerNow();

  const [games, setGames] = useState<string[]>([]);
  useEffect(() => {
    api
      .meta()
      .then((m) => setGames(m.games))
      .catch(() => undefined);
  }, []);

  // Wired up in the reservation step.
  function handleReserve(offer: Offer, quantity: number) {
    notifications.show({
      message: `Reserving ${quantity} × ${offer.name} is connected in the next step.`,
    });
  }

  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: 8, lg: 9 }}>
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
                    onReserve={handleReserve}
                    onLoginClick={onLoginClick}
                  />
                ))}
              </SimpleGrid>
            </>
          )}
        </Stack>
      </Grid.Col>

      <Grid.Col span={{ base: 12, md: 4, lg: 3 }}>
        {/* Stays in view while scrolling the offer list on wide screens. */}
        <Box pos="sticky" top={80}>
          <ReservationPanel />
        </Box>
      </Grid.Col>
    </Grid>
  );
}
