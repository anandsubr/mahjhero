// @vitest-environment jsdom
// marketing/assets/subscribe.js against the real sign-up markup from
// /how-hosting-works/: the four answers from POST /api/subscribe, and the
// ?joined= return trip for visitors without JavaScript.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SCRIPT = readFileSync(join(__dirname, 'subscribe.js'), 'utf8');
const PAGE = readFileSync(join(__dirname, '..', 'how-hosting-works', 'index.html'), 'utf8');
const TIPS = PAGE.match(/<section class="tips"[\s\S]*?<\/section>/)![0];

const OK = "You're on the list.";
const BAD_EMAIL = 'Check that email address.';
const FAILED = "That didn't go through. Try again in a minute.";

function setUp(search = '') {
  window.history.replaceState({}, '', `/how-hosting-works/${search}`);
  document.body.innerHTML = TIPS;
  new Function(SCRIPT)();
}

const status = () => document.getElementById('tips-status')!;
const form = () => document.querySelector<HTMLFormElement>('form[data-subscribe]');
const flush = () => new Promise((r) => setTimeout(r, 0));

function respond(res: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (res instanceof Error) throw res;
    return res;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function submit(email: string) {
  (document.getElementById('tips-email') as HTMLInputElement).value = email;
  const event = new Event('submit', { bubbles: true, cancelable: true });
  form()!.dispatchEvent(event);
  await flush();
  await flush();
  return event;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('hosting-tips sign-up', () => {
  it('posts JSON to exactly /api/subscribe and replaces the form on success', async () => {
    setUp();
    const fetchMock = respond(new Response('{"ok":true}', { status: 200 }));
    const event = await submit('  ellie@example.com ');
    expect(event.defaultPrevented).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/subscribe');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'ellie@example.com',
      website: '',
      src: 'how_hosting_works',
    });
    expect(form()).toBeNull();
    expect(status().textContent).toBe(OK);
    expect(status().getAttribute('role')).toBe('status');
  });

  it('asks to check the address on a 400', async () => {
    setUp();
    respond(new Response('{"ok":false,"error":"email"}', { status: 400 }));
    await submit('nope');
    expect(status().textContent).toBe(BAD_EMAIL);
    expect(form()).not.toBeNull();
    expect(form()!.querySelector('button')!.disabled).toBe(false);
  });

  it('says to try again on a 502', async () => {
    setUp();
    respond(new Response('{"ok":false,"error":"upstream"}', { status: 502 }));
    await submit('ellie@example.com');
    expect(status().textContent).toBe(FAILED);
    expect(form()).not.toBeNull();
  });

  it('says to try again when the request fails outright', async () => {
    setUp();
    respond(new TypeError('network'));
    await submit('ellie@example.com');
    expect(status().textContent).toBe(FAILED);
    expect(form()).not.toBeNull();
  });

  it('sends the honeypot value along for the server to judge', async () => {
    setUp();
    const fetchMock = respond(new Response('{"ok":true}', { status: 200 }));
    (document.getElementById('tips-website') as HTMLInputElement).value = 'spam.example';
    await submit('bot@example.com');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).website).toBe('spam.example');
  });

  it('shows the success message on ?joined=1 (no-JavaScript return)', () => {
    setUp('?joined=1');
    expect(status().textContent).toBe(OK);
    expect(form()).toBeNull();
  });

  it('shows the failure message on ?joined=0 and keeps the form', () => {
    setUp('?joined=0');
    expect(status().textContent).toBe(FAILED);
    expect(form()).not.toBeNull();
  });

  it('drops the no-JavaScript fragment messages, so only the status line speaks', () => {
    setUp('?joined=1');
    expect(document.getElementById('tips-joined')).toBeNull();
    expect(document.getElementById('tips-failed')).toBeNull();
    setUp('?joined=0');
    expect(document.getElementById('tips-joined')).toBeNull();
    expect(document.getElementById('tips-failed')).toBeNull();
    expect(status().textContent).toBe(FAILED);
  });

  it('says nothing without ?joined=', () => {
    setUp();
    expect(status().textContent).toBe('');
    expect(form()).not.toBeNull();
  });
});

describe('sign-up without JavaScript (no script runs)', () => {
  const CSS = readFileSync(join(__dirname, 'site.css'), 'utf8');
  const doc = new DOMParser().parseFromString(PAGE, 'text/html');

  it('pre-renders both redirect targets with the exact messages', () => {
    expect(doc.getElementById('tips-joined')?.textContent).toBe(OK);
    expect(doc.getElementById('tips-failed')?.textContent).toBe(FAILED);
    for (const id of ['tips-joined', 'tips-failed']) {
      expect(doc.getElementById(id)!.closest('#tips')).not.toBeNull();
      expect(doc.getElementById(id)!.className).toBe('signup-note');
    }
  });

  it('hides them by default and reveals each on :target', () => {
    expect(CSS).toMatch(/\.signup-note\s*\{[^}]*display:\s*none/);
    expect(CSS).toMatch(/\.signup-note:target\s*\{[^}]*display:\s*block/);
  });
});

describe('sign-up markup', () => {
  it('posts to /api/subscribe with an email field, a hidden honeypot and Sign me up', () => {
    document.body.innerHTML = TIPS;
    const f = form()!;
    expect(f.getAttribute('method')).toBe('post');
    expect(f.getAttribute('action')).toBe('/api/subscribe');
    const email = document.getElementById('tips-email') as HTMLInputElement;
    expect(email.type).toBe('email');
    expect(email.name).toBe('email');
    expect(document.querySelector('label[for="tips-email"]')).not.toBeNull();
    const trap = f.querySelector<HTMLInputElement>('input[name="website"]')!;
    expect(trap.getAttribute('tabindex')).toBe('-1');
    expect(trap.getAttribute('autocomplete')).toBe('off');
    expect(trap.getAttribute('aria-hidden')).toBe('true');
    const button = f.querySelector('button[type="submit"]')!;
    expect(button.className).toContain('btn-secondary');
    expect(button.textContent).toBe('Sign me up');
    expect(document.querySelector('#tips h2')!.textContent).toBe('Get hosting tips by email');
    expect(f.querySelector('a[href="/privacy/"]')).not.toBeNull();
  });
});
