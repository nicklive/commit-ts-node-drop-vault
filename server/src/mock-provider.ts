import { randomUUID } from 'node:crypto';
import express from 'express';

/**
 * A fake payment provider. It is mounted on the same server for convenience,
 * but talks to the store only the way a real provider would:
 * - the player's browser visits its pay page and chooses succeed or fail;
 * - the provider then POSTs a webhook to the store over HTTP;
 * - the browser is redirected back to the store, which does NOT treat the
 *   redirect as confirmation and waits for the webhook result instead.
 *
 * State is in memory: one payment per reservation reference.
 */
interface Payment {
  eventId: string;
  status: 'succeeded' | 'failed';
  deliveries: string[];
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Only same-site relative paths, so the pay page cannot be used as an open redirect. */
const safeReturn = (value: unknown) =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';

export function createMockProvider(opts: { webhookUrl: () => string }) {
  const router = express.Router();
  const payments = new Map<string, Payment>();

  async function deliver(reference: string, payment: Payment): Promise<void> {
    try {
      const res = await fetch(opts.webhookUrl(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: payment.eventId,
          reservationId: reference,
          status: payment.status,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { outcome?: string };
      payment.deliveries.push(`HTTP ${res.status} ${body.outcome ?? ''}`.trim());
    } catch (err) {
      payment.deliveries.push(`delivery failed: ${(err as Error).message}`);
    }
  }

  router.get('/pay/:reference', (req, res) => {
    const reference = req.params.reference;
    const amount = Number(req.query.amount);
    const returnTo = safeReturn(req.query.return);
    const existing = payments.get(reference);
    const action = `/provider/pay/${encodeURIComponent(reference)}?return=${encodeURIComponent(returnTo)}`;

    res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MockPay</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 420px; margin: 48px auto; padding: 0 16px; color: #222; }
  .card { border: 1px solid #ccc; border-radius: 8px; padding: 20px; }
  button { font-size: 16px; padding: 10px 16px; margin-right: 8px; cursor: pointer; }
  .ok { background: #1b7f3b; color: white; border: 0; } .fail { background: #b3261e; color: white; border: 0; }
  small { color: #666; } li { font-family: monospace; }
</style></head>
<body><div class="card">
  <h1>MockPay</h1>
  <p><small>Fake payment provider for DropVault Lite. No real money.</small></p>
  <p>Reference: <code>${escapeHtml(reference)}</code></p>
  ${Number.isFinite(amount) ? `<p>Amount: <strong>$${(amount / 100).toFixed(2)}</strong></p>` : ''}
  ${
    existing
      ? `<p>Already processed as <strong>${existing.status}</strong> (event <code>${escapeHtml(existing.eventId)}</code>).</p>
         <p>Webhook deliveries:</p><ul>${existing.deliveries.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>
         <form method="post" action="${escapeHtml(action)}">
           <input type="hidden" name="outcome" value="${existing.status}">
           <button type="submit">Resend webhook (duplicate)</button>
         </form>
         <p><a href="${escapeHtml(returnTo)}">Back to the store</a></p>`
      : `<form method="post" action="${escapeHtml(action)}">
           <p><label><input type="checkbox" name="duplicate" value="on"> Deliver the webhook twice</label></p>
           <button class="ok" name="outcome" value="succeeded" type="submit">Pay (succeed)</button>
           <button class="fail" name="outcome" value="failed" type="submit">Decline (fail)</button>
         </form>`
  }
</div></body></html>`);
  });

  router.post('/pay/:reference', async (req, res) => {
    const reference = req.params.reference;
    const returnTo = safeReturn(req.query.return);

    let payment = payments.get(reference);
    if (!payment) {
      const outcome = req.body?.outcome;
      if (outcome !== 'succeeded' && outcome !== 'failed') {
        res.status(400).send('outcome must be succeeded or failed');
        return;
      }
      payment = { eventId: `evt_${randomUUID()}`, status: outcome, deliveries: [] };
      payments.set(reference, payment);
      await deliver(reference, payment);
      if (req.body?.duplicate === 'on') await deliver(reference, payment);
    } else {
      // Same event id again: what a provider retry looks like.
      await deliver(reference, payment);
    }

    res.redirect(303, returnTo);
  });

  return router;
}
