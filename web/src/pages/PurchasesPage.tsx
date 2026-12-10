import { Button, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { useAuth } from '../auth';

interface PurchasesPageProps {
  onLoginClick: () => void;
}

const COLUMNS = ['Offer', 'Game', 'Quantity', 'Total', 'Time', 'Status'];

/** Layout only for now; real purchases are loaded in the My purchases step. */
export function PurchasesPage({ onLoginClick }: PurchasesPageProps) {
  const { player } = useAuth();
  return (
    <Stack>
      <Title order={2}>My purchases</Title>
      <Paper withBorder>
        <Table.ScrollContainer minWidth={600}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                {COLUMNS.map((c) => (
                  <Table.Th key={c}>{c}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              <Table.Tr>
                <Table.Td colSpan={COLUMNS.length}>
                  {player ? (
                    <Text c="dimmed" ta="center" py="lg">
                      Purchases for {player.displayName} are loaded in the My purchases step.
                    </Text>
                  ) : (
                    <Stack align="center" gap="xs" py="lg">
                      <Text c="dimmed">Log in to see your purchases.</Text>
                      <Button variant="light" onClick={onLoginClick}>
                        Log in
                      </Button>
                    </Stack>
                  )}
                </Table.Td>
              </Table.Tr>
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
    </Stack>
  );
}
