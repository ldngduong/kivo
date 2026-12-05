import { describe, expect, it } from 'vitest';
import { describeError, redactSecrets } from './redact.js';

describe('redactSecrets', () => {
  it('removes bearer tokens', () => {
    expect(redactSecrets('Authorization: Bearer eyJhbGciOi.payload.sig')).toBe(
      'Authorization: Bearer [redacted]',
    );
  });

  it('removes Telegram bot tokens', () => {
    expect(
      redactSecrets(
        'GET https://api.telegram.org/bot123456789:AAHfoo_bar-baz1234567890/sendMessage',
      ),
    ).toBe('GET https://api.telegram.org/bot[redacted]/sendMessage');
  });

  it('removes credentials from connection strings', () => {
    expect(redactSecrets('postgresql://owner:sup3rsecret@db:5432/app')).toBe(
      'postgresql://[redacted]@db:5432/app',
    );
  });

  it('removes secret assignments', () => {
    expect(redactSecrets('client_secret=abc123&grant=x')).toBe(
      'client_secret=[redacted]&grant=x',
    );
    expect(redactSecrets('"token": "abc.def"')).toContain('[redacted]');
  });

  it('truncates long messages', () => {
    const result = redactSecrets('x'.repeat(2_000));
    expect(result.length).toBeLessThanOrEqual(501);
    expect(result.endsWith('…')).toBe(true);
  });

  it('keeps harmless text intact', () => {
    expect(redactSecrets('Email delivery failed: connection refused')).toBe(
      'Email delivery failed: connection refused',
    );
  });

  it('removes provider API keys and Kivo PATs', () => {
    expect(
      redactSecrets(
        'OpenAI sk-proj-1234567890abcdef123456 Anthropic sk-ant-api03-abcdef1234567890',
      ),
    ).toBe('OpenAI [redacted-key] Anthropic [redacted-key]');
    expect(
      redactSecrets(
        'Resend re_1234567890abcdef Firecrawl fc-1234567890abcdef Kivo kivo_abcdef1234567890',
      ),
    ).toBe(
      'Resend [redacted-key] Firecrawl [redacted-key] Kivo [redacted-key]',
    );
  });

  it('describes unknown errors without leaking secrets', () => {
    expect(describeError(new Error('password=hunter2'))).toBe(
      'password=[redacted]',
    );
    expect(describeError('plain string')).toBe('plain string');
  });
});
