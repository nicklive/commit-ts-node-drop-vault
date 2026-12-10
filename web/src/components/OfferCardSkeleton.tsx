import { Card, Group, Skeleton, Stack } from '@mantine/core';

/** Placeholder card with the same shape as a real offer card. */
export function OfferCardSkeleton() {
  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Skeleton height={18} width={90} radius="xl" />
          <Skeleton height={18} width={60} radius="xl" />
        </Group>
        <Skeleton height={20} width="80%" />
        <Skeleton height={12} width="40%" />
        <Group justify="space-between" mt="xs">
          <Skeleton height={24} width={70} />
          <Skeleton height={12} width={90} />
        </Group>
        <Skeleton height={36} />
      </Stack>
    </Card>
  );
}
