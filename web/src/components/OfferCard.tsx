import { useState } from 'react';
import { Badge, Button, Card, Group, Progress, SegmentedControl, Stack, Text } from '@mantine/core';
import type { Offer } from '../api';
import { formatDateTime, formatPrice } from '../format';
import { CATEGORY_LABELS } from '../labels';
import { formatCountdown } from '../time';

export const MAX_UNITS = 3;

interface OfferCardProps {
  offer: Offer;
  /** Current server time, shared by all cards so they tick together. */
  now: number;
  loggedIn: boolean;
  /** Set while the player already holds a reservation (one at a time in the UI). */
  blockedReason?: string;
  /** True while a reserve request for this card is in flight. */
  reserving?: boolean;
  onReserve: (offer: Offer, quantity: number) => void;
  onLoginClick: () => void;
}

export function OfferCard(props: OfferCardProps) {
  const { offer, now, loggedIn, blockedReason, reserving, onReserve, onLoginClick } = props;
  const [quantity, setQuantity] = useState('1');

  // Opening is judged against server time locally, so the button unlocks at
  // zero without waiting for the next refresh. The server re-checks anyway.
  const opensIn = offer.opensAt - now;
  const upcoming = opensIn > 0;
  const soldOut = !upcoming && offer.available <= 0;
  const maxUnits = Math.max(1, Math.min(MAX_UNITS, offer.available));
  const qty = Math.min(Number(quantity), maxUnits);

  const status = upcoming
    ? { label: 'Upcoming', color: 'blue' }
    : soldOut
      ? { label: 'Sold out', color: 'gray' }
      : { label: 'Live', color: 'teal' };

  return (
    <Card withBorder padding="md">
      <Stack gap="sm" h="100%">
        <Group justify="space-between">
          <Badge variant="light">{CATEGORY_LABELS[offer.category] ?? offer.category}</Badge>
          <Badge color={status.color}>{status.label}</Badge>
        </Group>

        <div>
          <Text fw={600} lineClamp={2}>
            {offer.name}
          </Text>
          <Text size="sm" c="dimmed">
            {offer.game}
          </Text>
        </div>

        <Group justify="space-between" align="flex-end">
          <Text size="xl" fw={700}>
            {formatPrice(offer.priceCents)}
          </Text>
          <Text size="sm" c="dimmed">
            {upcoming ? `${offer.stock} units` : `${offer.available} of ${offer.stock} left`}
          </Text>
        </Group>

        {upcoming ? (
          <Text size="sm">
            Opens in{' '}
            <Text span fw={700} ff="monospace">
              {formatCountdown(opensIn)}
            </Text>{' '}
            <Text span c="dimmed" size="xs">
              ({formatDateTime(offer.opensAt)})
            </Text>
          </Text>
        ) : (
          <Progress
            value={(offer.available / offer.stock) * 100}
            color={soldOut ? 'gray' : 'teal'}
            size="sm"
            aria-label="Units left"
          />
        )}

        <Stack gap="xs" mt="auto">
          {!upcoming && !soldOut && loggedIn && !blockedReason && (
            <SegmentedControl
              fullWidth
              size="xs"
              value={String(qty)}
              onChange={setQuantity}
              data={['1', '2', '3'].map((v) => ({
                value: v,
                label: `${v} unit${v === '1' ? '' : 's'}`,
                disabled: Number(v) > offer.available,
              }))}
              aria-label="Quantity"
            />
          )}
          {upcoming ? (
            <Button disabled>Opens in {formatCountdown(opensIn)}</Button>
          ) : soldOut ? (
            <Button disabled>Sold out</Button>
          ) : !loggedIn ? (
            <Button variant="light" onClick={onLoginClick}>
              Log in to reserve
            </Button>
          ) : blockedReason ? (
            <Button disabled>{blockedReason}</Button>
          ) : (
            <Button loading={reserving} onClick={() => onReserve(offer, qty)}>
              Reserve {qty} · {formatPrice(offer.priceCents * qty)}
            </Button>
          )}
        </Stack>
      </Stack>
    </Card>
  );
}
