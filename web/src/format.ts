export const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const formatDateTime = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
