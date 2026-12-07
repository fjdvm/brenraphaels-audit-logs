// Deletion notices go out through the notifications service's App email (POST /emails/app).
export type NoticeEmail = {
  to: string; title: string; body: string;
  button: { label: string; link: string }; idempotencyKey: string;
};
export type Notifier = { send(email: NoticeEmail): Promise<boolean> };

/** Queues one email; true when the notifications service accepted it. Never throws. */
export function httpNotifier(baseUrl: string, apiKey: string, fetchImpl: typeof fetch = fetch): Notifier {
  const url = `${baseUrl.replace(/\/+$/, '')}/emails/app`;
  return {
    async send({ to, title, body, button, idempotencyKey }) {
      try {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
          body: JSON.stringify({ to, app: 'Portal', title, body, button }),
          signal: AbortSignal.timeout(10_000),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}
