// Who gets Deletion notices: the portal's active Admin, CEO and VP Users (ADR-0007).
// The portal owns Users and Roles, so the job asks it on every run instead of keeping its own list.

/** The recipients' email addresses from the portal. Throws when the portal can't be asked, so no run emails nobody. */
export async function portalRecipients(url: string, secret: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const response = await fetchImpl(url, {
    headers: { authorization: `Bearer ${secret}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`The portal answered ${response.status} for the retention recipients`);
  const body = await response.json() as { recipients?: { email?: unknown }[] };
  const emails = (body.recipients ?? []).map(recipient => recipient.email).filter((email): email is string => typeof email === 'string' && email.includes('@'));
  return [...new Set(emails.map(email => email.trim()))];
}

/** The fallback list from RETENTION_NOTICE_RECIPIENTS: comma-separated addresses. */
export const listedRecipients = (list: string) => list.split(',').map(address => address.trim()).filter(Boolean);
