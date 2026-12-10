import { useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { api, ApiError, type Purchase } from '../api';
import { useAuth } from '../auth';
import { formatDateTime, formatPrice } from '../format';

interface PurchasesPageProps {
  onLoginClick: () => void;
}

const COLUMNS = ['Offer', 'Game', 'Quantity', 'Total', 'Time', 'Status'];

const STATUS = {
  confirmed: {
    label: 'Confirmed',
    color: 'teal',
    hint: 'The payment provider confirmed this payment.',
  },
  refund_required: {
    label: 'Refund required',
    color: 'orange',
    hint: 'The payment arrived after the hold expired and the units were sold to someone else. No units were taken; the payment is marked for refund.',
  },
} as const;

export function PurchasesPage({ onLoginClick }: PurchasesPageProps) {
  const { player } = useAuth();
  const playerId = player?.id ?? null;
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Which request the shown data belongs to: player plus a manual refresh count.
  const [refreshCount, setRefreshCount] = useState(0);
  const requestKey = `${playerId}:${refreshCount}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  // The server returns only the logged-in player's orders; the page never
  // sends a player id.
  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    api.purchases().then(
      (res) => {
        if (cancelled) return;
        setPurchases(res.purchases);
        setError(null);
        setLoadedKey(requestKey);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : 'Could not load purchases');
        setLoadedKey(requestKey);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [playerId, requestKey]);

  const loading = playerId !== null && loadedKey !== requestKey;
  // Never show rows loaded for a different player while the new ones load.
  const rows = loadedKey?.startsWith(`${playerId}:`) ? purchases : [];

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>My purchases</Title>
          {player && (
            <Text size="sm" c="dimmed">
              Orders for {player.displayName}. An order appears once the payment provider's
              webhook has been processed.
            </Text>
          )}
        </div>
        {player && (
          <Button variant="default" size="xs" loading={loading} onClick={() => setRefreshCount((n) => n + 1)}>
            Refresh
          </Button>
        )}
      </Group>

      {error && (
        <Alert color="red" variant="light" title="Could not load purchases">
          {error}
        </Alert>
      )}

      {!player ? (
        <MessageBox>
          <Text c="dimmed">Log in to see your purchases.</Text>
          <Button variant="light" onClick={onLoginClick}>
            Log in
          </Button>
        </MessageBox>
      ) : !loading && rows.length === 0 && !error ? (
        <MessageBox>
          <Text c="dimmed" ta="center">
            No purchases yet. Reserve a live drop and pay to see it here.
          </Text>
        </MessageBox>
      ) : (
        <Paper withBorder>
          <Table.ScrollContainer minWidth={640}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  {COLUMNS.map((c) => (
                    <Table.Th key={c}>{c}</Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {loading && rows.length === 0
                  ? Array.from({ length: 3 }, (_, i) => (
                      <Table.Tr key={i}>
                        {COLUMNS.map((c) => (
                          <Table.Td key={c}>
                            <Skeleton height={14} />
                          </Table.Td>
                        ))}
                      </Table.Tr>
                    ))
                  : rows.map((p) => {
                      const status = STATUS[p.status];
                      return (
                        <Table.Tr key={p.id}>
                          <Table.Td fw={500}>{p.offerName}</Table.Td>
                          <Table.Td>{p.game}</Table.Td>
                          <Table.Td>{p.quantity}</Table.Td>
                          <Table.Td>{formatPrice(p.totalCents)}</Table.Td>
                          <Table.Td>{formatDateTime(p.createdAt)}</Table.Td>
                          <Table.Td>
                            <Tooltip label={status.hint} multiline w={260} withArrow>
                              <Badge color={status.color} variant="light">
                                {status.label}
                              </Badge>
                            </Tooltip>
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}
    </Stack>
  );
}

function MessageBox({ children }: { children: ReactNode }) {
  return (
    <Paper withBorder p="xl">
      <Stack align="center" gap="xs">
        {children}
      </Stack>
    </Paper>
  );
}
