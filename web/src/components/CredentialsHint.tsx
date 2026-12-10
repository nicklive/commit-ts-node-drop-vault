import { Alert, Code, Text, type BoxProps } from '@mantine/core';

interface CredentialsHintProps extends Pick<BoxProps, 'visibleFrom' | 'hiddenFrom'> {
  /** `alert`: full info box (login form). `compact`: one dimmed line (header). */
  variant?: 'alert' | 'compact';
}

/** Points to where the seeded test accounts are documented. */
export function CredentialsHint({ variant = 'alert', ...boxProps }: CredentialsHintProps) {
  if (variant === 'compact') {
    return (
      <Text size="xs" c="dimmed" {...boxProps}>
        Test logins: <Code>README.md</Code> → Test logins
      </Text>
    );
  }

  return (
    <Alert variant="light" color="blue" title="Test accounts" {...boxProps}>
      Two players are seeded for testing. Their usernames and passwords are listed in{' '}
      <Code>README.md</Code> under <strong>Test logins</strong>.
    </Alert>
  );
}
