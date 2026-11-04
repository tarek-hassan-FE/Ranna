// Clipboard contents are untrusted. Pairing tokens are distinct from ticket links.
export const PAIR_PREFIX = 'ranna-pair:v1:';
export const PAIR_LIFETIME = 90 * 86400;
export function pairingToken(text: string) {
  const match = /^ranna-pair:v1:([A-Za-z0-9_-]{43})$/.exec(text.trim());
  return match?.[1] ?? null;
}
export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}
export async function pairRequest(input: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/alerts/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), cache: 'no-store', signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'pairing-failed');
  return result as { paired?: boolean; revoked?: boolean; enabled?: boolean; muted?: boolean; full?: boolean; ticketUrl?: string; clipboard?: string };
}
