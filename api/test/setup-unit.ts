/**
 * Environment for unit tests. Unit tests import modules that instantiate
 * `AppConfigService` at import time, so the variables it validates must exist
 * even though no database or Redis connection is opened.
 */
process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.FRONTEND_URL = 'http://localhost:5179';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAMESITE = 'lax';
process.env.DATABASE_URL =
  'postgresql://unit:unit@127.0.0.1:5432/unit?schema=public';
process.env.REDIS_URL = 'redis://127.0.0.1:6379/0';
process.env.APP_ENCRYPTION_KEY = 'dGVzdC1lbmNyeXB0aW9uLWtleS0zMi1ieXRlcy1vayE=';
process.env.SESSION_ABSOLUTE_TTL_HOURS = '24';
process.env.SESSION_IDLE_TTL_HOURS = '2';
process.env.REFRESH_TOKEN_TTL_DAYS = '30';
process.env.RESEND_API_KEY = '';
process.env.MAIL_FROM = 'MyWorkspace <onboarding@resend.dev>';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.LOG_LEVEL = 'silent';
process.env.LOG_FORMAT = 'json';
