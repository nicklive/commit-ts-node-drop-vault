import { useEffect, useState } from 'react';
import { Group, Text } from '@mantine/core';

type Status = 'checking' | 'online' | 'offline';

/** Small footer indicator showing whether the web app can reach the API. */
export function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((r) => (r.ok ? 'online' : 'offline'))
      .catch(() => 'offline' as const)
      .then((s) => {
        if (!cancelled) setStatus(s);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const color = status === 'online' ? 'teal' : status === 'offline' ? 'red' : 'dimmed';
  return (
    <Group h="100%" px="md" justify="flex-end">
      <Text size="xs" c={color}>
        API {status}
      </Text>
    </Group>
  );
}
