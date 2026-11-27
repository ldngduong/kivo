/**
 * Environment for integration tests. Runs before any test module is imported,
 * so `ConfigModule.forRoot()` validates these values, not the developer's `.env`.
 *
 * Tests never touch the development database: they use TEST_DATABASE_URL and
 * TEST_REDIS_URL, and a separate BullMQ prefix would still be isolated by the
 * Redis database number.
 */
import 'dotenv/config';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testRedisUrl = process.env.TEST_REDIS_URL;

if (!testDatabaseUrl || !testRedisUrl) {
  throw new Error(
    'TEST_DATABASE_URL and TEST_REDIS_URL must be set (see .env.example)',
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.REDIS_URL = testRedisUrl;
process.env.FRONTEND_URL = 'http://localhost:5179, http://localhost:5180';
process.env.PORT = '3001';
process.env.LOG_LEVEL = 'silent';
process.env.LOG_FORMAT = 'json';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAMESITE = 'lax';
process.env.TRUST_PROXY = '0';
process.env.APP_ENCRYPTION_KEY = 'dGVzdC1lbmNyeXB0aW9uLWtleS0zMi1ieXRlcy1vayE=';
process.env.SESSION_ABSOLUTE_TTL_HOURS = '24';
process.env.SESSION_IDLE_TTL_HOURS = '2';
process.env.REFRESH_TOKEN_TTL_DAYS = '30';
process.env.REMINDER_RECONCILE_INTERVAL_MS = '60000';
process.env.REMINDER_DUE_GRACE_SECONDS = '120';
process.env.BOOKMARK_FETCH_TIMEOUT_MS = '4000';
process.env.BOOKMARK_FETCH_MAX_BYTES = '131072';
process.env.BOOKMARK_FETCH_MAX_REDIRECTS = '3';
process.env.RESEND_API_KEY = '';
process.env.RESEND_API_BASE_URL = 'http://127.0.0.1:4598';
process.env.MAIL_FROM = 'MyWorkspace <test@resend.dev>';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.TELEGRAM_API_BASE_URL = 'http://127.0.0.1:1';
process.env.R2_ACCOUNT_ID = '';
process.env.R2_ACCESS_KEY_ID = '';
process.env.R2_SECRET_ACCESS_KEY = '';
process.env.R2_BUCKET = '';
process.env.R2_PUBLIC_BASE_URL = '';
process.env.FIRECRAWL_API_KEY = '';
process.env.FIRECRAWL_API_URL = 'https://api.firecrawl.dev';
process.env.INSTALL_TOKEN = '';
