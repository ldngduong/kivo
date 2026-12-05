import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { TestApplication } from '../utils/test-app.js';
import { createTestApplication } from '../utils/test-app.js';
import { resetDatabase, resetRedis } from '../utils/database.js';
import {
  apiClient,
  provisionOwner,
  type OwnerFixture,
} from '../utils/fixtures.js';

describe('Delivery provider settings', () => {
  let context: TestApplication;
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let owner: OwnerFixture;

  beforeAll(async () => {
    context = await createTestApplication();
    app = context.app;
    prisma = context.prisma;
    redis = context.redis;
  });

  afterAll(async () => {
    await context.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await resetRedis(redis);
    owner = await provisionOwner(app);
  });

  const client = () => apiClient(app, owner.cookie);

  it('starts with nothing configured when the instance has no fallbacks', async () => {
    const response = await client().get('/api/v1/settings/providers');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      email: {
        configured: false,
        hint: null,
        source: 'none',
        from: null,
        notificationEmail: null,
      },
      telegram: { configured: false, hint: null, source: 'none' },
      r2: {
        configured: false,
        hint: null,
        source: 'none',
        bucket: null,
        accountIdHint: null,
        accessKeyIdHint: null,
        publicBaseUrl: null,
      },
      firecrawl: {
        configured: false,
        hint: null,
        source: 'none',
        apiUrl: 'https://api.firecrawl.dev',
      },
      ai: {
        configured: false,
        enabled: false,
        hint: null,
        source: 'none',
        provider: null,
        baseUrl: null,
        model: null,
      },
    });
  });

  it('stores a Resend key encrypted and exposes only a hint', async () => {
    const response = await client()
      .put('/api/v1/settings/providers')
      .send({
        email: {
          apiKey: 're_live_key_12345678',
          from: 'Owner <owner@example.com>',
        },
      });

    expect(response.status).toBe(200);
    expect(response.body.email).toEqual({
      configured: true,
      hint: '••••5678',
      source: 'user',
      from: 'Owner <owner@example.com>',
      notificationEmail: null,
    });
    expect(JSON.stringify(response.body)).not.toContain('re_live_key_12345678');

    const row = await prisma.userProviderSettings.findUniqueOrThrow({
      where: { userId: owner.userId },
    });
    expect(row.resendApiKeyEncrypted).toContain('v1.');
    expect(row.resendApiKeyEncrypted).not.toContain('re_live_key_12345678');
    expect(row.mailFrom).toBe('Owner <owner@example.com>');
  });

  it('stores a Telegram bot token and reports its source', async () => {
    const response = await client()
      .put('/api/v1/settings/providers')
      .send({
        telegram: { botToken: '123456789:AAHtestTokenForSettings1234' },
      });

    expect(response.status).toBe(200);
    expect(response.body.telegram).toMatchObject({
      configured: true,
      source: 'user',
    });
    expect(response.body.telegram.hint).toBe('••••1234');
  });

  it('clears one provider without touching the other', async () => {
    await client()
      .put('/api/v1/settings/providers')
      .send({
        email: { apiKey: 're_live_key_12345678' },
        telegram: { botToken: '123456789:AAHtestTokenForSettings1234' },
      });

    const cleared = await client().delete('/api/v1/settings/providers/email');

    expect(cleared.status).toBe(200);
    expect(cleared.body.email.configured).toBe(false);
    expect(cleared.body.telegram.configured).toBe(true);

    expect(
      (await client().delete('/api/v1/settings/providers/nope')).status,
    ).toBe(400);
  });

  it('validates the stored values', async () => {
    const badFrom = await client()
      .put('/api/v1/settings/providers')
      .send({ email: { from: 'not an address' } });
    expect(badFrom.status).toBe(400);
    expect(badFrom.body.code).toBe('VALIDATION_FAILED');

    const badToken = await client()
      .put('/api/v1/settings/providers')
      .send({ telegram: { botToken: 'nope' } });
    expect(badToken.status).toBe(400);

    const shortKey = await client()
      .put('/api/v1/settings/providers')
      .send({ email: { apiKey: 're_' } });
    expect(shortKey.status).toBe(400);
  });

  it('refuses to test email when nothing is configured', async () => {
    const response = await client().post(
      '/api/v1/settings/providers/email/test',
    );

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('CHANNEL_NOT_CONFIGURED');
  });

  it('reports a failed delivery instead of throwing when Resend rejects the call', async () => {
    await client()
      .put('/api/v1/settings/providers')
      .send({ email: { apiKey: 're_live_key_12345678' } });

    // The test environment points RESEND_API_BASE_URL at a closed port.
    const response = await client().post(
      '/api/v1/settings/providers/email/test',
    );

    expect(response.status).toBe(200);
    expect(response.body.delivered).toBe(false);
    expect(response.body.message).toMatch(/Resend request failed/i);
  });

  it('scopes settings to the authenticated account', async () => {
    await client()
      .put('/api/v1/settings/providers')
      .send({
        email: {
          apiKey: 're_owner_secret_9999',
          from: 'Owner <o@example.com>',
        },
      });

    const { createSyntheticUser } = await import('../utils/fixtures.js');
    const intruder = await createSyntheticUser(
      prisma,
      context.sessions,
      'intruder',
    );
    const intruderApi = apiClient(app, intruder.cookie);

    expect(
      (await intruderApi.get('/api/v1/settings/providers')).body.email
        .configured,
    ).toBe(false);
  });

  it('rejects malformed R2 accountId and invalid notificationEmail', async () => {
    const badR2 = await client()
      .put('/api/v1/settings/providers')
      .send({
        r2: { accountId: 'evil.example.com#' },
      });
    expect(badR2.status).toBe(400);

    const badEmail = await client()
      .put('/api/v1/settings/providers')
      .send({
        email: { notificationEmail: 'not-an-email<script>' },
      });
    expect(badEmail.status).toBe(400);
  });
});
