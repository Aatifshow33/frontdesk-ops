import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './tenants/route';
import { POST } from './tenants/[tenantId]/deactivate/route';

const { currentUser } = vi.hoisted(() => ({ currentUser: vi.fn() }));
vi.mock('@clerk/nextjs/server', () => ({ currentUser }));

const request = () => new NextRequest('https://web.example/api/admin/tenants?page=2');
const address = (emailAddress: string, status = 'verified') => ({
  emailAddress,
  verification: { status }
});

describe('web admin access', () => {
  const upstream = vi.fn();

  beforeEach(() => {
    vi.stubEnv('CLERK_SECRET_KEY', 'test-clerk-key');
    vi.stubEnv('NEXT_PUBLIC_ADMIN_EMAILS', 'one@example.org, Admin@Example.org ');
    vi.stubEnv('FRONTDESK_API_BASE_URL', 'https://api.example');
    vi.stubEnv('FRONTDESK_ADMIN_API_SECRET', 'admin-test-value');
    vi.stubEnv('FRONTDESK_INTERNAL_API_SECRET', 'legacy-test-value');
    vi.stubGlobal('fetch', upstream);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('denies requests when Clerk is unavailable', async () => {
    vi.stubEnv('CLERK_SECRET_KEY', '');
    expect((await GET(request())).status).toBe(503);
    expect(currentUser).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    ['signed out', null, 401],
    ['ordinary member', { primaryEmailAddress: address('member@example.org') }, 403],
    ['unverified primary', { primaryEmailAddress: address('admin@example.org', 'unverified') }, 403],
    ['only a secondary email matches', {
      primaryEmailAddress: address('member@example.org'),
      emailAddresses: [address('admin@example.org')]
    }, 403],
    ['no primary email', { primaryEmailAddress: null }, 403]
  ] as const)('denies reads and writes for %s', async (_case, user, status) => {
    currentUser.mockResolvedValue(user);
    expect((await GET(request())).status).toBe(status);
    const write = new NextRequest('https://web.example/api/admin/tenants/tenant/deactivate', {
      method: 'POST'
    });
    expect((await POST(write, { params: Promise.resolve({ tenantId: 'tenant' }) })).status).toBe(status);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('denies a verified user when the allowlist is empty', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADMIN_EMAILS', '');
    currentUser.mockResolvedValue({ primaryEmailAddress: address('admin@example.org') });
    expect((await GET(request())).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards an allowlisted read with the admin credential and disables caching', async () => {
    currentUser.mockResolvedValue({ primaryEmailAddress: address('admin@example.org') });
    upstream.mockResolvedValue(Response.json({ tenants: [] }));
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ tenants: [] });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(upstream).toHaveBeenCalledExactlyOnceWith('https://api.example/v1/admin/tenants?page=2',
      expect.objectContaining({
        headers: { Authorization: 'Bearer admin-test-value' }, cache: 'no-store', redirect: 'error'
      }));
  });
});
