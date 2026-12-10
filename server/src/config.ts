function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number, got "${raw}"`);
  }
  return value;
}

const apiPort = numberFromEnv('API_PORT', 3001);

export const config = {
  apiPort,
  /** How long a reservation holds its units. */
  holdMs: numberFromEnv('RESERVATION_MINUTES', 5) * 60_000,
  /** How often the background sweeper releases expired holds. */
  sweepIntervalMs: numberFromEnv('SWEEP_SECONDS', 5) * 1000,
  dbPath: process.env.DB_PATH ?? 'data/dropvault.db',
  /** Where the mock provider delivers webhooks (server to server). */
  webhookUrl: process.env.WEBHOOK_URL ?? `http://localhost:${apiPort}/api/webhooks/payments`,
};
