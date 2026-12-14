import { afterEach, describe, expect, it, vi } from 'vitest';
import { getWebOrigin } from '../web-origin.js';

describe('configured Frontdesk web origin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the canonical HTTPS origin without a trailing slash', () => {
    vi.stubEnv('FRONTDESK_WEB_URL', ' https://Desk.example.test:8443/ ');
    expect(getWebOrigin()).toBe('https://desk.example.test:8443');
  });

  it.each([
    undefined, '', 'invalid', '//desk.example.test', 'https://desk.example.test:invalid',
    'http://desk.example.test', 'https://user:pass@desk.example.test', 'https://desk.example.test/a',
    'https://desk.example.test/?query', 'https://desk.example.test/#fragment',
    'http://localhost:3000', 'https://127.0.0.1', 'https://127.0.0.2', 'https://localhost.', 'http://[::1]:3000'
  ])('rejects missing or unsafe production configuration (%s)', (value) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('FRONTDESK_WEB_URL', value);
    expect(getWebOrigin()).toBeNull();
  });

  it('accepts the configured browser origin and excludes former defaults', async () => {
    vi.stubEnv('FRONTDESK_WEB_URL', 'https://desk.example.test/');
    const { buildServer } = await import('../../server.js');
    const app = await buildServer();
    try {
      const allowed = await app.inject({
        method: 'GET', url: '/healthz', headers: { origin: 'https://desk.example.test' }
      });
      expect(allowed.statusCode).toBe(200);
      expect(allowed.headers['access-control-allow-origin']).toBe('https://desk.example.test');
      for (const origin of ['https://skybridgecx.co', 'https://www.skybridgecx.co', 'https://other.test']) {
        const response = await app.inject({ method: 'GET', url: '/healthz', headers: { origin } });
        expect(response.headers['access-control-allow-origin']).toBeUndefined();
      }
    } finally {
      await app.close();
    }
  });

  it('allows HTTP for local development only on loopback', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('FRONTDESK_WEB_URL', 'http://localhost:3000/');
    expect(getWebOrigin()).toBe('http://localhost:3000');
    vi.stubEnv('FRONTDESK_WEB_URL', 'http://localhost.example.test');
    expect(getWebOrigin()).toBeNull();
  });
});
