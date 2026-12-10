import type { ReactNode } from 'react';
import { Alert, Button, Card, Group, Loader, Progress, Stack, Text, Title } from '@mantine/core';
import type { ReservationView } from '../api';
import { formatPrice } from '../format';
import { formatCountdown } from '../time';

interface ReservationPanelProps {
  reservation: ReservationView | null;
  loading: boolean;
  awaitingPayment: boolean;
  /** Hold length in ms, for the progress bar. */
  holdMs: number | null;
  now: number;
  onPay: () => void;
  onDismiss: () => void;
  onShowPurchases: () => void;
}

export function ReservationPanel(props: ReservationPanelProps) {
  const { reservation, loading, awaitingPayment, holdMs, now } = props;

  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Title order={4}>Your reservation</Title>
        {loading ? (
          <Group gap="xs">
            <Loader size="xs" />
            <Text size="sm" c="dimmed">
              Loading reservation…
            </Text>
          </Group>
        ) : !reservation ? (
          <Text size="sm" c="dimmed">
            Reserve 1 to 3 units of a live drop to hold them
            {holdMs ? ` for ${formatHold(holdMs)}` : ' for a few minutes'} while you pay. Holds
            cannot be extended.
          </Text>
        ) : (
          <>
            <Summary reservation={reservation} />
            <Body {...props} reservation={reservation} awaitingPayment={awaitingPayment} now={now} />
          </>
        )}
      </Stack>
    </Card>
  );
}

function formatHold(ms: number): string {
  const minutes = ms / 60_000;
  return minutes >= 1 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${ms / 1000} seconds`;
}

function Summary({ reservation }: { reservation: ReservationView }) {
  return (
    <div>
      <Text fw={600}>{reservation.offerName}</Text>
      <Text size="sm" c="dimmed">
        {reservation.quantity} unit{reservation.quantity === 1 ? '' : 's'} ·{' '}
        {formatPrice(reservation.totalCents)}
      </Text>
    </div>
  );
}

function Body({
  reservation,
  awaitingPayment,
  holdMs,
  now,
  onPay,
  onDismiss,
  onShowPurchases,
}: ReservationPanelProps & { reservation: ReservationView }) {
  if (reservation.status === 'active') {
    const left = reservation.expiresAt - now;
    const countdown = (
      <Stack gap={4}>
        <Group justify="space-between">
          <Text size="sm">Held for</Text>
          <Text fw={700} ff="monospace" c={left < 60_000 ? 'red' : undefined}>
            {left > 0 ? formatCountdown(left) : 'expiring…'}
          </Text>
        </Group>
        {holdMs && (
          <Progress
            value={Math.max(0, Math.min(100, (left / holdMs) * 100))}
            color={left < 60_000 ? 'red' : 'indigo'}
            size="sm"
            aria-label="Hold time left"
          />
        )}
      </Stack>
    );

    if (awaitingPayment) {
      return (
        <>
          {countdown}
          <Alert variant="light" color="blue">
            <Group gap="xs" wrap="nowrap">
              <Loader size="xs" />
              <Text size="sm">
                Waiting for payment confirmation from the provider. Returning from the pay page does
                not confirm the purchase.
              </Text>
            </Group>
          </Alert>
        </>
      );
    }

    return (
      <>
        {countdown}
        <Button onClick={onPay} disabled={left <= 0}>
          Pay {formatPrice(reservation.totalCents)}
        </Button>
        <Text size="xs" c="dimmed">
          If you do not pay in time, the units go back to stock for everyone.
        </Text>
      </>
    );
  }

  const outcome = describeOutcome(reservation);
  return (
    <>
      <Alert variant="light" color={outcome.color} title={outcome.title}>
        {outcome.text}
      </Alert>
      <Group grow>
        {reservation.orderStatus && (
          <Button variant="light" onClick={onShowPurchases}>
            My purchases
          </Button>
        )}
        <Button variant="default" onClick={onDismiss}>
          Dismiss
        </Button>
      </Group>
    </>
  );
}

function describeOutcome(r: ReservationView): { title: string; color: string; text: ReactNode } {
  if (r.orderStatus === 'confirmed') {
    return {
      title: 'Purchase confirmed',
      color: 'teal',
      text: 'The payment provider confirmed your payment. The items are yours.',
    };
  }
  if (r.orderStatus === 'refund_required') {
    return {
      title: 'Payment arrived too late',
      color: 'orange',
      text: 'Your hold had expired and the units were sold to someone else. Your payment is marked for refund.',
    };
  }
  if (r.status === 'failed') {
    return {
      title: 'Payment declined',
      color: 'red',
      text: 'The payment failed, so the held units went back to stock.',
    };
  }
  return {
    title: 'Reservation expired',
    color: 'gray',
    text: 'The hold ended before a payment was confirmed. The units went back to stock.',
  };
}
