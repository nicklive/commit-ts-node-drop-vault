import { useState, type FormEvent } from 'react';
import { Alert, Button, Modal, PasswordInput, Stack, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { CredentialsHint } from './CredentialsHint';

interface LoginModalProps {
  opened: boolean;
  onClose: () => void;
}

export function LoginModal({ opened, onClose }: LoginModalProps) {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function close() {
    setPassword('');
    setError(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const player = await login(username.trim(), password);
      notifications.show({ color: 'teal', message: `Logged in as ${player.displayName}` });
      setUsername('');
      close();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal opened={opened} onClose={close} title="Log in" centered>
      <form onSubmit={handleSubmit}>
        <Stack>
          <CredentialsHint />
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <TextInput
            label="Username"
            autoComplete="username"
            data-autofocus
            required
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          <Button type="submit" loading={submitting} disabled={!username.trim() || !password}>
            Log in
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
