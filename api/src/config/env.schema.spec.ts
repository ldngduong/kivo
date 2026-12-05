import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.schema.js';

const valid = (): Record<string, string> => ({
  NODE_ENV: 'test',
  PORT: '3100',
  FRONTEND_URL: 'http://localhost:5179, http://localhost:5180/',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db?schema=public',
  REDIS_URL: 'redis://localhost:6379/1',
  TRUST_PROXY: '1',
  APP_ENCRYPTION_KEY: Buffer.from('y'.repeat(32)).toString('base64'),
  SESSION_ABSOLUTE_TTL_HOURS: '24',
  SESSION_IDLE_TTL_HOURS: '2',
  COOKIE_SECURE: 'false',
  LOG_LEVEL: 'info',
  LOG_FORMAT: 'json',
});

describe('validateEnvironment', () => {
  it('coerces and defaults values', () => {
    const env = validateEnvironment(valid());

    expect(env.PORT).toBe(3100);
    expect(env.TRUST_PROXY).toBe(1);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.COOKIE_SAMESITE).toBe('lax');
    expect(env.FRONTEND_URL).toEqual([
      'http://localhost:5179',
      'http://localhost:5180',
    ]);
    expect(env.BOOKMARK_FETCH_TIMEOUT_MS).toBe(8_000);
    expect(env.TELEGRAM_API_BASE_URL).toBe('https://api.telegram.org');
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(env.SESSION_ABSOLUTE_TTL_HOURS).toBe(24);
    expect(env.SESSION_IDLE_TTL_HOURS).toBe(2);
  });

  it('accepts cookie-secure true as a boolean', () => {
    const env = validateEnvironment({ ...valid(), COOKIE_SECURE: 'true' });
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it.each([
    ['DATABASE_URL', 'DATABASE_URL'],
    ['REDIS_URL', 'REDIS_URL'],
    ['FRONTEND_URL', 'FRONTEND_URL'],
    ['APP_ENCRYPTION_KEY', 'APP_ENCRYPTION_KEY'],
  ])('reports a missing %s', (key, expected) => {
    const env = valid();
    delete env[key];
    expect(() => validateEnvironment(env)).toThrow(new RegExp(expected));
  });

  it('accepts a comma-separated FRONTEND_URL and strips trailing slashes', () => {
    const env = validateEnvironment({
      ...valid(),
      FRONTEND_URL: 'https://app.example.com/, https://admin.example.com',
    });
    expect(env.FRONTEND_URL).toEqual([
      'https://app.example.com',
      'https://admin.example.com',
    ]);
  });

  it('rejects a FRONTEND_URL entry with a path', () => {
    expect(() =>
      validateEnvironment({
        ...valid(),
        FRONTEND_URL: 'https://app.example.com/dashboard',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('rejects a FRONTEND_URL with no usable origin', () => {
    expect(() => validateEnvironment({ ...valid(), FRONTEND_URL: '' })).toThrow(
      /FRONTEND_URL/,
    );
  });

  it('rejects a malformed encryption key', () => {
    expect(() =>
      validateEnvironment({ ...valid(), APP_ENCRYPTION_KEY: 'not base64!!' }),
    ).toThrow(/APP_ENCRYPTION_KEY/);
  });

  it('rejects a non-postgres database URL', () => {
    expect(() =>
      validateEnvironment({ ...valid(), DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => validateEnvironment({ ...valid(), PORT: '70000' })).toThrow(
      /PORT/,
    );
  });

  it('rejects an unknown cookie SameSite mode', () => {
    expect(() =>
      validateEnvironment({ ...valid(), COOKIE_SAMESITE: 'sometimes' }),
    ).toThrow(/COOKIE_SAMESITE/);
  });

  it('treats blank optional values as absent', () => {
    const env = validateEnvironment({
      ...valid(),
      RESEND_API_KEY: '',
      TELEGRAM_BOT_TOKEN: '   ',
      COOKIE_DOMAIN: '',
    });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.TELEGRAM_BOT_TOKEN).toBeUndefined();
    expect(env.COOKIE_DOMAIN).toBeUndefined();
  });

  it('defaults the Resend endpoint and sender', () => {
    const env = validateEnvironment(valid());
    expect(env.RESEND_API_BASE_URL).toBe('https://api.resend.com');
    expect(env.MAIL_FROM).toBe('Kivo Workspace <onboarding@resend.dev>');
    expect(env.RESEND_API_KEY).toBeUndefined();
  });
});
