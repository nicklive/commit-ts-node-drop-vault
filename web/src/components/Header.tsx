import { Avatar, Button, Group, Menu, Skeleton, Tabs, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useAuth } from '../auth';
import { CredentialsHint } from './CredentialsHint';

export type View = 'offers' | 'purchases';

interface HeaderProps {
  view: View;
  onViewChange: (view: View) => void;
  onLoginClick: () => void;
}

export function Header({ view, onViewChange, onLoginClick }: HeaderProps) {
  const { player, restoring, logout } = useAuth();

  async function handleLogout() {
    await logout();
    notifications.show({ message: 'Logged out' });
  }

  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="sm" wrap="nowrap">
        <Title order={3} size="h4" style={{ whiteSpace: 'nowrap' }}>
          DropVault
          <Text span inherit visibleFrom="xs">
            {' '}
            Lite
          </Text>
        </Title>
        <Tabs
          value={view}
          onChange={(value) => value && onViewChange(value as View)}
          variant="pills"
        >
          <Tabs.List style={{ flexWrap: 'nowrap' }}>
            <Tabs.Tab value="offers">Offers</Tabs.Tab>
            <Tabs.Tab value="purchases">
              <Text span inherit visibleFrom="xs">
                My purchases
              </Text>
              <Text span inherit hiddenFrom="xs">
                Purchases
              </Text>
            </Tabs.Tab>
          </Tabs.List>
        </Tabs>
      </Group>

      {restoring ? (
        <Skeleton height={36} width={120} />
      ) : player ? (
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Button
              variant="subtle"
              aria-label={`Account menu for ${player.displayName}`}
              leftSection={
                <Avatar size="sm" color="indigo" radius="xl">
                  {player.displayName.charAt(0)}
                </Avatar>
              }
            >
              <Text span inherit visibleFrom="xs">
                {player.displayName}
              </Text>
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>
              <Text size="xs">Logged in as {player.username}</Text>
            </Menu.Label>
            <Menu.Item onClick={handleLogout}>Log out</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      ) : (
        <Group gap="sm" wrap="nowrap">
          <CredentialsHint variant="compact" visibleFrom="md" />
          <Button variant="light" onClick={onLoginClick}>
            Log in
          </Button>
        </Group>
      )}
    </Group>
  );
}
