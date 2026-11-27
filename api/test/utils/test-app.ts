import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import type { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import type { SessionService } from '../../src/modules/auth/session.service.js';

export interface TestApplication {
  app: INestApplication;
  prisma: PrismaService;
  redis: RedisService;
  sessions: SessionService;
  close: () => Promise<void>;
}

export interface TestApplicationOverrides {
  /** Providers replaced in the DI container (use the class as the token). */
  overrides?: Array<{ provide: unknown; useValue: unknown }>;
}

/**
 * Builds the real `AppModule` against the test database and Redis, with the
 * same pipes, filters, guards, security headers and CSRF protection as
 * production (`setupApplication`).
 *
 * Modules are imported dynamically so `ConfigModule.forRoot()` sees the
 * environment this test has prepared (for example the fake identity provider's
 * port), not the developer's `.env`.
 */
export async function createTestApplication(
  options: TestApplicationOverrides = {},
): Promise<TestApplication> {
  const [
    { AppModule },
    { AppConfigService },
    { setupApplication },
    { PrismaService },
    { RedisService },
    { SessionService },
  ] = await Promise.all([
    import('../../src/app.module.js'),
    import('../../src/config/configuration.js'),
    import('../../src/setup-app.js'),
    import('../../src/infrastructure/database/prisma.service.js'),
    import('../../src/infrastructure/redis/redis.service.js'),
    import('../../src/modules/auth/session.service.js'),
  ]);

  let builder = Test.createTestingModule({ imports: [AppModule] });
  for (const override of options.overrides ?? []) {
    builder = builder
      .overrideProvider(override.provide)
      .useValue(override.useValue);
  }
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication({ logger: false });
  setupApplication(app, app.get(AppConfigService));
  await app.init();

  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);

  return {
    app,
    prisma,
    redis,
    sessions: app.get(SessionService),
    close: async () => {
      await app.close();
    },
  };
}
