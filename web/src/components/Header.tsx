import { Button, Group, Tabs, Title } from '@mantine/core';
import { CredentialsHint } from './CredentialsHint';

export type View = 'offers' | 'purchases';

interface HeaderProps {
  view: View;
  onViewChange: (view: View) => void;
  onLoginClick: () => void;
}

export function Header({ view, onViewChange, onLoginClick }: HeaderProps) {
  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="lg" wrap="nowrap">
        <Title order={3} size="h4" style={{ whiteSpace: 'nowrap' }}>
          DropVault Lite
        </Title>
        <Tabs
          value={view}
          onChange={(value) => value && onViewChange(value as View)}
          variant="pills"
        >
          <Tabs.List>
            <Tabs.Tab value="offers">Offers</Tabs.Tab>
            <Tabs.Tab value="purchases">My purchases</Tabs.Tab>
          </Tabs.List>
        </Tabs>
      </Group>

      <Group gap="sm" wrap="nowrap">
        <CredentialsHint variant="compact" visibleFrom="md" />
        <Button variant="light" onClick={onLoginClick}>
          Log in
        </Button>
      </Group>
    </Group>
  );
}
