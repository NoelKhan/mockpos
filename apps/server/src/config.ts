import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.string().default(''),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  DATABASE_PATH: z.string().default('./data/mockpos.db'),
  JWT_SECRET: z.string().optional(),
  TOKEN_TTL: z.string().default('12h'),
  CORS_ORIGINS: z.string().default(''),
  /** Seed the demo menu + staff on first run. Defaults to off in production. */
  SEED_DEMO: bool.optional(),
  /** First-run manager PIN when SEED_DEMO=false. */
  SEED_MANAGER_PIN: z
    .string()
    .regex(/^\d{4,8}$/)
    .optional(),
  DEFAULT_TIMEZONE: z.string().default('Australia/Sydney'),
  /** Directory containing the exported Expo web build to serve at "/". */
  WEB_DIR: z.string().default(''),
  LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
  GLOBAL_RATE_LIMIT: z.coerce.number().int().min(1).default(600),
  LOG_LEVEL: z.string().default('info'),
});

export interface Config {
  nodeEnv: 'development' | 'test' | 'production';
  /** Human label shown in the app: dev | staging | production. */
  environment: string;
  host: string;
  port: number;
  databasePath: string;
  jwtSecret: string;
  tokenTtl: string;
  corsOrigins: string[];
  seedDemo: boolean;
  seedManagerPin?: string;
  defaultTimezone: string;
  webDir: string;
  loginRateLimit: number;
  globalRateLimit: number;
  logLevel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const e = parsed.data;
  const production = e.NODE_ENV === 'production';

  if (production && (!e.JWT_SECRET || e.JWT_SECRET.length < 32)) {
    throw new Error('JWT_SECRET must be set to at least 32 characters in production');
  }

  return {
    nodeEnv: e.NODE_ENV,
    environment:
      e.APP_ENV || (production ? 'production' : e.NODE_ENV === 'test' ? 'test' : 'development'),
    host: e.HOST,
    port: e.PORT,
    databasePath: e.DATABASE_PATH,
    jwtSecret: e.JWT_SECRET ?? 'dev-only-secret-do-not-use-in-production-0000',
    tokenTtl: e.TOKEN_TTL,
    corsOrigins: e.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    seedDemo: e.SEED_DEMO ?? !production,
    seedManagerPin: e.SEED_MANAGER_PIN,
    defaultTimezone: e.DEFAULT_TIMEZONE,
    webDir: e.WEB_DIR,
    loginRateLimit: e.LOGIN_RATE_LIMIT,
    globalRateLimit: e.GLOBAL_RATE_LIMIT,
    logLevel: e.LOG_LEVEL,
  };
}
