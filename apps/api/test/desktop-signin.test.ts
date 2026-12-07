import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { env } from '../src/core/env';
import { TestApp } from './harness';

const t = new TestApp();
const WEB = 'http://localhost:3000';
beforeAll(async () => {
  await t.start();
  // Google sign-in switched on, with Google itself played by a stub below.
  Object.assign(env, { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
});
afterAll(async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
  await t.stop();
});
afterEach(() => vi.restoreAllMocks());

/** Google's token and profile answers for one person. */
function fakeGoogle(email: string) {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'google-access' });
    if (url.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return Response.json({ sub: `google-${email}`, email, email_verified: true, name: 'Desktop Person' });
    }
    return real(input, init);
  });
}

const secret = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

/** Runs the browser half: start with the desktop return, then Google's callback. */
async function browserSignIn(query: string) {
  const browser = request.agent(t.app.getHttpServer());
  const start = await browser.get(`/v1/auth/oauth/google/start${query}`).expect(302);
  const state = new URL(start.headers.location as string).searchParams.get('state')!;
  return browser.get(`/v1/auth/oauth/google/callback?code=google-code&state=${state}`);
}

describe('signing in to the Windows app through the browser', () => {
  it('hands the account back to the app, which alone can redeem it, once', async () => {
    fakeGoogle(t.unique('desk') + '@example.com');
    const { verifier, challenge } = secret();
    const back = await browserSignIn(`?desktop=51234&challenge=${challenge}`);
    expect(back.status).toBe(303);
    const to = new URL(back.headers.location as string);
    expect(`${to.origin}${to.pathname}`).toBe('http://127.0.0.1:51234/faith-auth');
    // The browser itself gets no session: only the app will.
    expect(String(back.headers['set-cookie'] ?? '')).not.toContain('faith_session=');
    const code = to.searchParams.get('code')!;

    const app = request.agent(t.app.getHttpServer());
    const redeemed = await app.post('/v1/auth/desktop/redeem').set('origin', WEB).send({ code, verifier }).expect(200);
    expect(String(redeemed.headers['set-cookie'])).toContain('faith_session=');
    expect((await app.get('/v1/me').expect(200)).body.profile.displayName).toBe('Desktop Person');
    await request(t.app.getHttpServer()).post('/v1/auth/desktop/redeem').set('origin', WEB).send({ code, verifier }).expect(400);
  });

  it('refuses a code without the secret that started the sign-in', async () => {
    fakeGoogle(t.unique('desk') + '@example.com');
    const { challenge } = secret();
    const back = await browserSignIn(`?desktop=51235&challenge=${challenge}`);
    const code = new URL(back.headers.location as string).searchParams.get('code')!;
    await request(t.app.getHttpServer()).post('/v1/auth/desktop/redeem').set('origin', WEB).send({ code, verifier: secret().verifier }).expect(400);
  });

  it('keeps a plain web sign-in on the web, and ignores a malformed desktop return', async () => {
    fakeGoogle(t.unique('web') + '@example.com');
    const web = await browserSignIn('');
    expect(web.headers.location).toBe(`${WEB}/app`);
    expect(String(web.headers['set-cookie'])).toContain('faith_session=');
    fakeGoogle(t.unique('web') + '@example.com');
    const odd = await browserSignIn('?desktop=80&challenge=short');
    expect(odd.headers.location).toBe(`${WEB}/app`);
  });

  it('hands a sign-in started in the Android or iOS app back through a faith:// link', async () => {
    fakeGoogle(t.unique('phone') + '@example.com');
    const { verifier, challenge } = secret();
    const back = await browserSignIn(`?desktop=app&challenge=${challenge}`);
    expect(back.status).toBe(303);
    const to = new URL(back.headers.location as string);
    expect(`${to.protocol}//${to.host}`).toBe('faith://auth');
    expect(String(back.headers['set-cookie'] ?? '')).not.toContain('faith_session=');
    const code = to.searchParams.get('code')!;
    // The phone app redeems from its own native code: no Origin header at all.
    const redeemed = await request(t.app.getHttpServer()).post('/v1/auth/desktop/redeem').send({ code, verifier }).expect(200);
    expect(String(redeemed.headers['set-cookie'])).toContain('faith_session=');
  });
});
