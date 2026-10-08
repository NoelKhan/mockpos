// Boots the built API + web bundle on a throwaway database for the e2e run.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = join(root, 'apps/server/dist/server.js');
const web = join(root, 'apps/app/dist');

if (!existsSync(server) || !existsSync(join(web, 'index.html'))) {
  console.error('Build first: `npm run build` (needs apps/server/dist and apps/app/dist).');
  process.exit(1);
}

const dataDir = mkdtempSync(join(tmpdir(), 'mockpos-e2e-'));
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', server], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'development',
    PORT: process.env.E2E_PORT ?? '4100',
    HOST: '127.0.0.1',
    DATABASE_PATH: join(dataDir, 'e2e.db'),
    WEB_DIR: web,
    SEED_DEMO: 'true',
    DEFAULT_TIMEZONE: 'Australia/Sydney',
    LOGIN_RATE_LIMIT: '1000',
    GLOBAL_RATE_LIMIT: '100000',
    LOG_LEVEL: 'warn',
  },
});

const stop = () => {
  child.kill('SIGTERM');
  rmSync(dataDir, { recursive: true, force: true });
};
process.on('SIGTERM', () => {
  stop();
  process.exit(0);
});
process.on('SIGINT', () => {
  stop();
  process.exit(0);
});
child.on('exit', (code) => {
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(code ?? 0);
});
