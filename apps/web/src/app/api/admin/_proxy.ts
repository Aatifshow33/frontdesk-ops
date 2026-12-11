import { currentUser } from '@clerk/nextjs/server';
import { NextRequest, NextResponse } from 'next/server';

type ProxyAdminRequestInput = {
  request: NextRequest;
  path: string;
  method?: 'GET' | 'POST' | 'PUT';
  forwardQuery?: boolean;
  body?: unknown;
};

function getApiUrl() {
  const base =
    process.env.FRONTDESK_API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    process.env.NEXT_PUBLIC_FRONTDESK_API_BASE_URL;

  return base ? base.replace(/\/$/, '') : null;
}

function getAdminSecret() {
  const secret = process.env.FRONTDESK_ADMIN_API_SECRET ?? process.env.FRONTDESK_INTERNAL_API_SECRET;
  return secret && secret.trim().length > 0 ? secret : null;
}

async function readProxyResponse(response: Response) {
  const text = await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {
      raw: text
    };
  }
}

export async function proxyAdminRequest({
  request,
  path,
  method = 'GET',
  forwardQuery = false,
  body
}: ProxyAdminRequestInput) {
  if (!process.env.CLERK_SECRET_KEY) {
    return NextResponse.json({ error: 'Admin authentication unavailable' }, { status: 503 });
  }

  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign-in required' }, { status: 401 });
  }

  const primary = user.primaryEmailAddress;
  const adminEmails = (process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (
    primary?.verification?.status !== 'verified' ||
    !adminEmails.includes(primary.emailAddress.toLowerCase())
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const apiUrl = getApiUrl();
  if (!apiUrl) {
    return NextResponse.json({ error: 'Admin API base URL not configured' }, { status: 503 });
  }

  const adminSecret = getAdminSecret();
  if (!adminSecret) {
    return NextResponse.json({ error: 'Admin not configured' }, { status: 503 });
  }

  const pathname = path.startsWith('/') ? path : `/${path}`;
  const queryString = forwardQuery ? new URL(request.url).searchParams.toString() : '';
  const targetUrl = `${apiUrl}${pathname}${queryString ? `?${queryString}` : ''}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${adminSecret}`
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(targetUrl, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      cache: 'no-store'
    });

    const data = await readProxyResponse(response);
    return NextResponse.json(data, {
      status: response.status,
      headers: { 'Cache-Control': 'private, no-store' }
    });
  } catch {
    return NextResponse.json({ error: 'Failed to reach admin API' }, { status: 502 });
  }
}
