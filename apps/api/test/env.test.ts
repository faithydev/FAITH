import { afterEach, describe, expect, it, vi } from 'vitest';

const saved = { ...process.env };

/** Reads the settings module afresh under these variables. */
async function settings(vars: Record<string, string | undefined>) {
  process.env = { ...saved, ...vars };
  vi.resetModules();
  return (await import('../src/core/env')).env;
}

afterEach(() => {
  process.env = { ...saved };
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('media server settings', () => {
  it('takes the address the way the LiveKit dashboard shows it, stray spaces and all', async () => {
    const env = await settings({
      MEDIA_PROVIDER: 'livekit', LIVEKIT_URL: ' https://faith-abc.livekit.cloud/ ', LIVEKIT_API_KEY: ' APIabc ', LIVEKIT_API_SECRET: 'secret-value\n',
    });
    expect(env.MEDIA_PROVIDER).toBe('livekit');
    expect(env.LIVEKIT_URL).toBe('wss://faith-abc.livekit.cloud');
    expect(env.LIVEKIT_API_KEY).toBe('APIabc');
    expect(env.LIVEKIT_API_SECRET).toBe('secret-value');
  });

  it('switches calls off, rather than stopping the whole API, when a value is missing or wrong', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await settings({ MEDIA_PROVIDER: 'livekit', LIVEKIT_URL: undefined, LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's' })).MEDIA_PROVIDER).toBe('none');
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining('LIVEKIT_URL'));
    expect((await settings({ MEDIA_PROVIDER: 'livekit', LIVEKIT_URL: 'faith-abc.livekit.cloud', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's' })).MEDIA_PROVIDER).toBe('none');
  });
});
