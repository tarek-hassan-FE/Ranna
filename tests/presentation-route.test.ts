import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { HttpError } from '../lib/http-security.ts';
import { plans, annualPrice } from '../lib/plans.ts';

// Exercise the real route while substituting only its verified-auth boundary
// and Next's redirect adapter. isCreator's identity checks have separate coverage.
let authError: Error | undefined;
(globalThis as any).__presentationAuth = async () => { if (authError) throw authError; };
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/creator/presentation/route.ts')) {
      if (specifier === '../../../lib/creator') return { url: 'fixture:creator', shortCircuit: true };
      if (specifier === 'next/server') return { url: 'fixture:next', shortCircuit: true };
      if (specifier === '../../../lib/http-security') return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'fixture:creator') return { format: 'module', source: 'export const creatorContext = (...args) => globalThis.__presentationAuth(...args);', shortCircuit: true };
    if (url === 'fixture:next') return { format: 'module', source: 'export const NextResponse = { redirect(url, init) { return new Response(null, {...init, status:307, headers:{...init.headers, Location:String(url)}}); } };', shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { GET } = await import('../app/creator/presentation/route.ts');
hooks.deregister();
const request = new Request('https://ranna.example/creator/presentation') as never;

test('presentation denies anonymous and non-creator users without returning deck content', async () => {
  for (const status of [401, 403]) {
    authError = new HttpError(status, 'Denied');
    const response = await GET(request);
    assert.equal(response.status, status === 401 ? 307 : 404);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.match(response.headers.get('X-Robots-Tag')!, /noindex/);
    if (status === 401) assert.equal(response.headers.get('Location'), 'https://ranna.example/auth?next=presentation');
    assert.doesNotMatch(await response.text(), /<section|Book a demo|799/);
  }
});
test('creator receives complete standalone deck with fresh script nonce and private headers', async () => {
  authError = undefined;
  const first = await GET(request), second = await GET(request);
  assert.equal(first.status, 200);
  const html = await first.text();
  assert.equal((html.match(/<section /g) || []).length, 11);
  assert.match(html, /Book a demo/);
  assert.doesNotMatch(html, /assisted onboarding|priority support/);
  const nonce = html.match(/<script nonce="([^"]+)"/)![1];
  assert.ok(first.headers.get('Content-Security-Policy')!.includes(`'nonce-${nonce}'`));
  assert.match(first.headers.get('Content-Security-Policy')!, /font-src 'self' data:/);
  assert.notEqual(first.headers.get('Content-Security-Policy'), second.headers.get('Content-Security-Policy'));
  assert.equal(first.headers.get('Cache-Control'), 'private, no-store');
  assert.match(first.headers.get('X-Robots-Tag')!, /noindex/);
  for (const plan of plans) {
    assert.ok(html.includes(`<bdi>${plan.price.toLocaleString('en-US')}</bdi>`));
    assert.ok(html.includes(`${plan.staff} team accounts`));
    assert.ok(html.includes(`${plan.tickets.toLocaleString('en-US')} monthly visits`));
    assert.ok(html.includes(annualPrice(plan.price).toLocaleString('en-US')));
  }
});
