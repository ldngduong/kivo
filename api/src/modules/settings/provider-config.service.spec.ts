import { describe, expect, it } from 'vitest';
import type { AppConfigService } from '../../config/configuration.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { seal } from '../../common/utils/secret-box.js';
import { ProviderConfigService } from './provider-config.service.js';

const KEY = Buffer.from('test-encryption-key-32-bytes-ok!');

interface StubRow {
  userId: string;
  resendApiKeyEncrypted: string | null;
  mailFrom: string | null;
  notificationEmail: string | null;
  telegramBotTokenEncrypted: string | null;
}

class StubPrisma {
  row: StubRow | null = null;

  readonly userProviderSettings = {
    findUnique: async ({ where }: { where: { userId: string } }) =>
      this.row?.userId === where.userId ? this.row : null,
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { userId: string };
      create: Partial<StubRow>;
      update: Partial<StubRow>;
    }) => {
      this.row = this.row
        ? { ...this.row, ...update }
        : {
            userId: where.userId,
            resendApiKeyEncrypted: null,
            mailFrom: null,
            notificationEmail: null,
            telegramBotTokenEncrypted: null,
            ...create,
          };
      return this.row;
    },
    update: async ({ data }: { data: Partial<StubRow> }) => {
      this.row = { ...(this.row as StubRow), ...data };
      return this.row;
    },
  };
}

const build = (overrides: Record<string, unknown> = {}) => {
  const prisma = new StubPrisma();
  const config = {
    resendApiKey: undefined,
    mailFrom: 'MyWorkspace <onboarding@resend.dev>',
    telegramBotToken: undefined,
    encryptionKey: KEY,
    ...overrides,
  } as unknown as AppConfigService;
  return {
    service: new ProviderConfigService(
      prisma as unknown as PrismaService,
      config,
    ),
    prisma,
  };
};

describe('ProviderConfigService', () => {
  it('reports nothing configured when neither the user nor the instance has credentials', async () => {
    const { service } = build();
    const status = await service.describe('user-1');

    expect(status.email).toEqual({
      configured: false,
      hint: null,
      source: 'none',
      from: null,
      notificationEmail: null,
    });
    expect(status.telegram).toEqual({
      configured: false,
      hint: null,
      source: 'none',
    });
  });

  it('falls back to the instance environment values', async () => {
    const { service } = build({
      resendApiKey: 're_instance_key_abcd',
      telegramBotToken: '123456789:AAHinstanceTokenForTests123456',
    });

    expect(await service.getEmail('user-1')).toEqual({
      apiKey: 're_instance_key_abcd',
      from: 'MyWorkspace <onboarding@resend.dev>',
      notificationEmail: null,
      source: 'instance',
    });
    expect((await service.describe('user-1')).telegram.hint).toBe('••••3456');
  });

  it('prefers the user credentials and never stores them in plain text', async () => {
    const { service, prisma } = build({
      resendApiKey: 're_instance_key_abcd',
    });

    await service.update('user-1', {
      email: {
        apiKey: 're_user_secret_9876',
        from: 'Owner <owner@example.com>',
      },
      telegram: { botToken: '987654321:AAHuserTokenForTesting1234567' },
    });

    expect(prisma.row?.resendApiKeyEncrypted).toContain('v1.');
    expect(prisma.row?.resendApiKeyEncrypted).not.toContain(
      're_user_secret_9876',
    );
    expect(prisma.row?.telegramBotTokenEncrypted).not.toContain('987654321');

    const status = await service.describe('user-1');
    expect(status.email).toEqual({
      configured: true,
      hint: '••••9876',
      source: 'user',
      from: 'Owner <owner@example.com>',
      notificationEmail: null,
    });
    expect(status.telegram.source).toBe('user');
    expect(await service.getEmail('user-1')).toMatchObject({
      apiKey: 're_user_secret_9876',
      source: 'user',
    });
  });

  it('ignores a stored value it cannot decrypt and uses the instance fallback', async () => {
    const { service, prisma } = build({ resendApiKey: 're_instance_key_abcd' });
    prisma.row = {
      userId: 'user-1',
      resendApiKeyEncrypted: seal('re_broken', Buffer.alloc(32, 7)),
      mailFrom: null,
      notificationEmail: null,
      telegramBotTokenEncrypted: null,
    };

    const email = await service.getEmail('user-1');
    expect(email).toMatchObject({
      apiKey: 're_instance_key_abcd',
      source: 'instance',
    });
  });

  it('clears one provider without touching the other', async () => {
    const { service, prisma } = build();
    await service.update('user-1', {
      email: { apiKey: 're_user_secret_9876' },
      telegram: { botToken: '987654321:AAHuserTokenForTesting1234567' },
    });

    await service.clear('user-1', 'email');

    expect(prisma.row?.resendApiKeyEncrypted).toBeNull();
    expect(prisma.row?.telegramBotTokenEncrypted).not.toBeNull();
  });
});
