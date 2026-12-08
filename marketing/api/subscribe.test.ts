// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import subscribeModule, { handle, isValidEmail } from './subscribe';

const env = { RESEND_API_KEY: 're_test', RESEND_AUDIENCE_ID: 'aud_123' };

function fakeFetch(status = 200, body: unknown = { object: 'contact', id: 'c1' }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, impl };
}

function jsonReq(body: unknown, method = 'POST') {
  return new Request('https://mahjhero.com/api/subscribe', {
    method,
    headers: { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
}

function formReq(fields: Record<string, string>) {
  return new Request('https://mahjhero.com/api/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

describe('isValidEmail', () => {
  it('accepts a normal address', () => expect(isValidEmail('a@b.co')).toBe(true));
  it.each(['', 'a', 'a@b', 'a@@b.co', ' a@b.co'])('rejects %j', (s) => {
    expect(isValidEmail(s)).toBe(false);
  });
  it('rejects a 255-character address', () => {
    expect(isValidEmail('a'.repeat(250) + '@b.co')).toBe(false);
  });
});

describe('handle', () => {
  it('405 on GET, no fetch', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq(null, 'GET'), env, f.impl);
    expect(res.status).toBe(405);
    expect(f.calls).toHaveLength(0);
  });

  it('413 on a body over 2048 bytes', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: 'a@b.co', src: 'x'.repeat(3000) }), env, f.impl);
    expect(res.status).toBe(413);
    expect(f.calls).toHaveLength(0);
  });

  it('400 on an invalid email, no fetch', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: 'nope' }), env, f.impl);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'email' });
    expect(f.calls).toHaveLength(0);
  });

  it('honeypot returns 200 without fetching', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: 'a@b.co', website: 'x' }), env, f.impl);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(f.calls).toHaveLength(0);
  });

  it('valid email makes one Resend call', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: '  Host@Example.COM ' }), env, f.impl);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0];
    expect(url).toBe('https://api.resend.com/contacts');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test');
    const sent = JSON.parse(String(init.body));
    expect(sent.email).toBe('host@example.com');
    expect('unsubscribed' in sent).toBe(false);
    expect(sent.segments).toEqual([{ id: 'aud_123' }]);
  });

  it.each([
    [409, { message: 'conflict' }],
    [422, { name: 'validation_error', message: 'Contact already exists' }],
  ])('treats Resend %i (already exists) as success', async (status, body) => {
    const f = fakeFetch(status, body);
    const res = await handle(jsonReq({ email: 'a@b.co' }), env, f.impl);
    expect(res.status).toBe(200);
  });

  it('502 on a 4xx that is not an already-exists error', async () => {
    const f = fakeFetch(422, { message: 'Invalid segment id' });
    const res = await handle(jsonReq({ email: 'a@b.co' }), env, f.impl);
    expect(res.status).toBe(502);
  });

  it('502 when Resend answers 500', async () => {
    const f = fakeFetch(500, { message: 'boom' });
    const res = await handle(jsonReq({ email: 'a@b.co' }), env, f.impl);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'upstream' });
  });

  it('502 when fetch throws', async () => {
    const impl = (async () => {
      throw new Error('network');
    }) as typeof fetch;
    const res = await handle(jsonReq({ email: 'a@b.co' }), env, impl);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'upstream' });
  });

  it('502 without RESEND_API_KEY, no fetch', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: 'a@b.co' }), { RESEND_AUDIENCE_ID: 'aud_123' }, f.impl);
    expect(res.status).toBe(502);
    expect(f.calls).toHaveLength(0);
  });

  it('form success redirects with joined=1', async () => {
    const f = fakeFetch();
    const res = await handle(formReq({ email: 'a@b.co', src: 'guide' }), env, f.impl);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/how-hosting-works/?joined=1#tips-joined');
  });

  it('form failures redirect with joined=0', async () => {
    const f = fakeFetch();
    const bad = await handle(formReq({ email: 'nope' }), env, f.impl);
    expect(bad.status).toBe(303);
    expect(bad.headers.get('Location')).toBe('/how-hosting-works/?joined=0#tips-failed');
    const down = await handle(formReq({ email: 'a@b.co' }), env, fakeFetch(500).impl);
    expect(down.headers.get('Location')).toBe('/how-hosting-works/?joined=0#tips-failed');
  });
});

describe('hardening', () => {
  afterEach(() => vi.restoreAllMocks());

  it('filled honeypot wins over a bad or empty email (JSON)', async () => {
    for (const email of ['nope', '']) {
      const f = fakeFetch();
      const res = await handle(jsonReq({ email, website: 'x' }), env, f.impl);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(f.calls).toHaveLength(0);
    }
  });

  it('filled honeypot wins over a bad email (form)', async () => {
    const f = fakeFetch();
    const res = await handle(formReq({ email: 'nope', website: 'x' }), env, f.impl);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/how-hosting-works/?joined=1#tips-joined');
    expect(f.calls).toHaveLength(0);
  });

  it('form 413 redirects to joined=0', async () => {
    const f = fakeFetch();
    const res = await handle(formReq({ email: 'a@b.co', src: 'x'.repeat(3000) }), env, f.impl);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/how-hosting-works/?joined=0#tips-failed');
    expect(f.calls).toHaveLength(0);
  });

  it('413 from Content-Length alone, before reading the body', async () => {
    const f = fakeFetch();
    const req = new Request('https://mahjhero.com/api/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '5000' },
      body: '{"email":"a@b.co"}',
    });
    const text = vi.spyOn(req, 'text');
    const res = await handle(req, env, f.impl);
    expect(res.status).toBe(413);
    expect(text).not.toHaveBeenCalled();
  });

  it('405 carries Allow: POST', async () => {
    const res = await handle(jsonReq(null, 'GET'), env, fakeFetch().impl);
    expect(res.headers.get('Allow')).toBe('POST');
  });

  it('502 without RESEND_AUDIENCE_ID, no fetch', async () => {
    const f = fakeFetch();
    const res = await handle(jsonReq({ email: 'a@b.co' }), { RESEND_API_KEY: 're_test' }, f.impl);
    expect(res.status).toBe(502);
    expect(f.calls).toHaveLength(0);
  });

  it('logs the missing variable by name', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await handle(jsonReq({ email: 'a@b.co' }), { RESEND_API_KEY: 're_secret' }, fakeFetch().impl);
    const logged = spy.mock.calls.flat().join(' ');
    expect(logged).toContain('RESEND_AUDIENCE_ID');
    expect(logged).not.toContain('re_secret');
  });

  it.each([null, [], ['a@b.co'], 'a@b.co'])('400 for JSON body %j', async (body) => {
    const f = fakeFetch();
    const res = await handle(jsonReq(body), env, f.impl);
    expect(res.status).toBe(400);
    expect(f.calls).toHaveLength(0);
  });

  it('never logs the email address', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwing = (async () => {
      throw new Error('failed for secret@example.com');
    }) as typeof fetch;
    await handle(jsonReq({ email: 'secret@example.com' }), env, throwing);
    await handle(jsonReq({ email: 'secret@example.com' }), env, fakeFetch(500).impl);
    expect(spy).toHaveBeenCalled();
    expect(JSON.stringify(spy.mock.calls)).not.toContain('secret@example.com');
  });
});

describe('default export', () => {
  it('exposes a fetch handler', () => {
    expect(typeof subscribeModule.fetch).toBe('function');
  });
});
