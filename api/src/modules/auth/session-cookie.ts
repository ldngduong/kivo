import type { CookieOptions, Request, Response } from 'express';
import type { AppConfigService } from '../../config/configuration.js';

/**
 * Cookie naming and attributes.
 *
 * `__Host-` is used wherever the deployment allows it (Secure, Path=/, no
 * Domain): browsers then reject attempts from a sibling host to set the cookie.
 * When a Domain or plain HTTP is configured, the unsuffixed name is used.
 */
export function sessionCookieName(config: AppConfigService): string {
  return config.cookieSecure && !config.cookieDomain
    ? '__Host-myworkspace.sid'
    : 'myworkspace.sid';
}

export function sessionCookieOptions(config: AppConfigService): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  };
}

export function setSessionCookie(
  response: Response,
  config: AppConfigService,
  token: string,
): void {
  response.cookie(sessionCookieName(config), token, {
    ...sessionCookieOptions(config),
    maxAge: config.sessionAbsoluteTtlMs,
  });
}

export function clearSessionCookie(
  response: Response,
  config: AppConfigService,
): void {
  response.clearCookie(sessionCookieName(config), sessionCookieOptions(config));
}

/**
 * Refresh token cookie. It is a separate opaque secret with a much longer
 * lifetime than the session cookie; it is only accepted by
 * `POST /api/v1/auth/refresh` and is rotated on every use.
 */
export function refreshCookieName(config: AppConfigService): string {
  return config.cookieSecure && !config.cookieDomain
    ? '__Host-myworkspace.refresh'
    : 'myworkspace.refresh';
}

export function refreshCookieOptions(config: AppConfigService): CookieOptions {
  return { ...sessionCookieOptions(config) };
}

export function setRefreshCookie(
  response: Response,
  config: AppConfigService,
  token: string,
  expiresAt: Date,
): void {
  response.cookie(refreshCookieName(config), token, {
    ...refreshCookieOptions(config),
    maxAge: Math.max(1_000, expiresAt.getTime() - Date.now()),
  });
}

export function clearRefreshCookie(
  response: Response,
  config: AppConfigService,
): void {
  response.clearCookie(refreshCookieName(config), refreshCookieOptions(config));
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() !== name) {
      continue;
    }
    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return undefined;
}
