import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfigService } from '../../config/configuration.js';
import { DeliveryError } from '../../common/errors/delivery-error.js';
import { EmailService } from './email.service.js';

const credentials = {
  apiKey: 're_test_key',
  from: 'MyWorkspace <no-reply@example.com>',
};

const build = (baseUrl = 'https://api.resend.com') =>
  new EmailService({
    resendApiBaseUrl: baseUrl,
  } as unknown as AppConfigService);

const message = {
  to: 'owner@example.com',
  subject: 'Reminder: test',
  text: 'Reminder body',
  html: '<p>Reminder body</p>',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EmailService (Resend)', () => {
  it('posts the email with the credentials it is given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'email_123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await build().send(message, credentials);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer re_test_key',
      'content-type': 'application/json',
    });

    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual({
      from: 'MyWorkspace <no-reply@example.com>',
      to: ['owner@example.com'],
      subject: 'Reminder: test',
      text: 'Reminder body',
      html: '<p>Reminder body</p>',
    });
  });

  it('uses the configured base URL', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await build('http://127.0.0.1:4598').send(message, credentials);
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:4598/emails');
  });

  it('omits html when the message has none', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await build().send({ to: 'a@b.c', subject: 'S', text: 'T' }, credentials);

    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.html).toBeUndefined();
    expect(body.text).toBe('T');
  });

  it('marks 4xx rejections permanent and surfaces the Resend message', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            statusCode: 403,
            name: 'validation_error',
            message: 'The example.com domain is not verified.',
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(build().send(message, credentials)).rejects.toMatchObject({
      name: 'DeliveryError',
      permanent: true,
    });

    try {
      await build().send(message, credentials);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as DeliveryError).message).toContain(
        'domain is not verified',
      );
      expect((error as DeliveryError).message).toContain('validation_error');
    }
  });

  it('treats 429 and 5xx as transient', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'rate limited' }), {
          status: 429,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    await expect(build().send(message, credentials)).rejects.toMatchObject({
      permanent: false,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('upstream down', { status: 503 })),
    );
    await expect(build().send(message, credentials)).rejects.toMatchObject({
      permanent: false,
    });
  });

  it('treats network failures as transient', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed')),
    );
    await expect(build().send(message, credentials)).rejects.toMatchObject({
      name: 'DeliveryError',
      permanent: false,
    });
  });
});
