const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

function resolveServeEntry() {
  const candidate = path.resolve(
    path.dirname(process.execPath),
    '../lib/node_modules/serve/build/main.js',
  );
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  try {
    return execSync('which serve', { encoding: 'utf8' }).trim();
  } catch {
    return 'serve';
  }
}

module.exports = {
  apps: [
    {
      name: 'kivo-api',
      cwd: path.join(__dirname, 'api'),
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork', // NestJS + BullMQ worker + cron scheduler must stay single-instance fork
      autorestart: true,
      watch: false,
      restart_delay: 3000,
      min_uptime: '10s',
      max_restarts: 10,
      max_memory_restart: '1G',
      time: true,
      env: {
        NODE_ENV: 'production',
        PORT: 3002,
      },
      error_file: path.join(__dirname, 'logs', 'api-error.log'),
      out_file: path.join(__dirname, 'logs', 'api-out.log'),
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
    {
      name: 'kivo-web',
      cwd: path.join(__dirname, 'web'),
      script: resolveServeEntry(),
      args: '-s dist -l tcp://0.0.0.0:3003 --no-clipboard',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      restart_delay: 3000,
      min_uptime: '5s',
      max_restarts: 10,
      max_memory_restart: '512M',
      time: true,
      env: {
        NODE_ENV: 'production',
        PORT: 3003,
      },
      error_file: path.join(__dirname, 'logs', 'web-error.log'),
      out_file: path.join(__dirname, 'logs', 'web-out.log'),
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
  ],
};
