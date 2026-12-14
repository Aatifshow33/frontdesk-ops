// Only server configuration can supply a destination for customer links.
export function getWebOrigin(): string | null {
  const value = process.env.FRONTDESK_WEB_URL?.trim();
  if (!value || !/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value)) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/\.$/, '');
  const local = host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host);
  if (local) {
    if (!['test', 'development'].includes(process.env.NODE_ENV ?? '')) return null;
  } else if (url.protocol !== 'https:') {
    return null;
  }
  return url.origin;
}
