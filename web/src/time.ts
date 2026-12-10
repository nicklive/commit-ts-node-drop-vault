import { useEffect, useState } from 'react';

/**
 * Difference between the server clock and this browser's clock, in ms.
 * Countdowns use server time so a wrong local clock cannot make a drop look
 * open early or a hold look longer than it is. (The server still enforces
 * both; this only keeps the display honest.)
 */
let offsetMs = 0;

/** Called by the API client with the `serverNow` value from responses. */
export function syncServerTime(serverNow: number): void {
  offsetMs = serverNow - Date.now();
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}

/** Current server time, re-rendering every `intervalMs`. */
export function useServerNow(intervalMs = 1000): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `mm:ss` under an hour, `1h 05m` under a day, `2d 3h` beyond. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${pad(minutes)}m`;
  return `${pad(minutes)}:${pad(seconds)}`;
}
