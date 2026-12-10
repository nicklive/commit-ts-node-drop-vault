import { Card, Stack, Text, Title } from '@mantine/core';

/** Layout only for now; holds, the countdown and checkout come in the reservation step. */
export function ReservationPanel() {
  return (
    <Card withBorder padding="md">
      <Stack gap="xs">
        <Title order={4}>Your reservation</Title>
        <Text size="sm" c="dimmed">
          Reserve 1 to 3 units of a live drop to hold them for a few minutes while you pay. Holds
          cannot be extended.
        </Text>
      </Stack>
    </Card>
  );
}
