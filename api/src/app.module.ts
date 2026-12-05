import { randomUUID } from 'node:crypto';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import {
  AppConfigModule,
  AppConfigService,
  LogFormat,
} from './config/configuration.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { PrismaModule } from './infrastructure/database/prisma.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { FirecrawlModule } from './infrastructure/firecrawl/firecrawl.module.js';
import { AgendaModule } from './modules/agenda/agenda.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SessionAuthGuard } from './modules/auth/guards/session-auth.guard.js';
import { BoardsModule } from './modules/boards/boards.module.js';
import { BookmarksModule } from './modules/bookmarks/bookmarks.module.js';
import { CalendarModule } from './modules/calendar/calendar.module.js';
import { DataPortabilityModule } from './modules/data-portability/data-portability.module.js';
import { EventsModule } from './modules/events/events.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InboxModule } from './modules/inbox/inbox.module.js';
import { NotesModule } from './modules/notes/notes.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { RemindersModule } from './modules/reminders/reminders.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { TasksModule } from './modules/tasks/tasks.module.js';
import { TokensModule } from './modules/tokens/tokens.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

@Module({
  imports: [
    AppConfigModule,

    // Structured JSON logs (pretty in local development).
    LoggerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.logLevel,
          genReqId: (request: IncomingMessage, response: ServerResponse) => {
            const existing = (request as IncomingMessage & { id?: string }).id;
            if (typeof existing === 'string') {
              return existing;
            }
            const incoming = request.headers['x-request-id'];
            const id =
              typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
                ? incoming
                : randomUUID();
            response.setHeader('x-request-id', id);
            return id;
          },
          redact: {
            paths: [
              'req.headers.cookie',
              'req.headers.authorization',
              'req.headers["x-install-token"]',
              'res.headers["set-cookie"]',
            ],
            censor: '[redacted]',
          },
          autoLogging: {
            ignore: (request: IncomingMessage) =>
              (request.url ?? '').startsWith('/api/v1/health'),
          },
          customLogLevel: (
            _request: IncomingMessage,
            response: ServerResponse,
            error: Error | undefined,
          ) => {
            if (error || response.statusCode >= 500) return 'error';
            if (response.statusCode >= 400) return 'warn';
            return 'info';
          },
          ...(config.logFormat === LogFormat.Pretty
            ? {
                transport: {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    translateTime: 'SYS:standard',
                    ignore: 'pid,hostname',
                  },
                },
              }
            : {}),
        },
      }),
    }),

    // Infrastructure
    PrismaModule,
    RedisModule,
    QueueModule,
    FirecrawlModule,
    ScheduleModule.forRoot(),

    // Rate limiting: a generous global ceiling; sensitive routes tighten it.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 180 }]),

    // Features
    UsersModule,
    AuthModule,
    WorkspacesModule,
    BoardsModule,
    TasksModule,
    BookmarksModule,
    RemindersModule,
    NotificationsModule,
    SettingsModule,
    StorageModule,
    SearchModule,
    AgendaModule,
    CalendarModule,
    NotesModule,
    InboxModule,
    TokensModule,
    EventsModule,
    DataPortabilityModule,
    AiModule,
    HealthModule,
  ],
  providers: [
    // Global guards run in registration order: throttle first, then auth.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
