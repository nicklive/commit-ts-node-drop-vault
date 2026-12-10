import { Box, Grid, SimpleGrid, Stack } from '@mantine/core';
import { OfferCardSkeleton } from '../components/OfferCardSkeleton';
import { OfferFilters } from '../components/OfferFilters';
import { ReservationPanel } from '../components/ReservationPanel';

export function OffersPage() {
  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: 8, lg: 9 }}>
        <Stack>
          <OfferFilters />
          <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }}>
            {Array.from({ length: 6 }, (_, i) => (
              <OfferCardSkeleton key={i} />
            ))}
          </SimpleGrid>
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
