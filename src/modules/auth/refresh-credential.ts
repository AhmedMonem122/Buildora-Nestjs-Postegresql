import type { Request } from 'express';

/**
 * Reads one cookie without logging or decoding it as anything other than a
 * cookie value. Refresh tokens are base64url, so decoding is only needed for
 * clients that percent-encode them.
 */
export function readCookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;

  if (typeof header !== 'string' || header.length === 0) {
    return undefined;
  }

  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');

    if (separator < 0 || pair.slice(0, separator).trim() !== name) {
      continue;
    }

    const rawValue = pair.slice(separator + 1).trim();

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return undefined;
}

/**
 * Selects the credential from the transport chosen by server configuration,
 * never by what the client happens to send. Mixed credentials are rejected by
 * the controller before this helper is used.
 */
export function extractRefreshToken(
  request: Request,
  cookieName: string | undefined,
): string | undefined {
  if (cookieName) {
    return readCookieValue(request, cookieName);
  }

  const bodyToken = (request.body as { refreshToken?: unknown } | undefined)?.refreshToken;

  return typeof bodyToken === 'string' ? bodyToken : undefined;
}
