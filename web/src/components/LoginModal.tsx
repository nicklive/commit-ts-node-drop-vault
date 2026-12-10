import { Button, Modal, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { CredentialsHint } from './CredentialsHint';

interface LoginModalProps {
  opened: boolean;
  onClose: () => void;
}

/** Layout only for now; submitting is wired up in the login step. */
export function LoginModal({ opened, onClose }: LoginModalProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Log in" centered>
      <form onSubmit={(e) => e.preventDefault()}>
        <Stack>
          <CredentialsHint />
          <TextInput label="Username" autoComplete="username" data-autofocus />
          <PasswordInput label="Password" autoComplete="current-password" />
          <Button type="submit" disabled>
            Log in
          </Button>
          <Text size="xs" c="dimmed" ta="center">
            Login is connected in the next step.
          </Text>
        </Stack>
      </form>
    </Modal>
  );
}
