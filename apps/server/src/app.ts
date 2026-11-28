import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import {
  DEMO_STAFF,
  PosEngine,
  PosError,
  type Actor,
  type PosErrorCode,
  type Repository,
} from '@mockpos/core';
import pkg from '../package.json' with { type: 'json' };
import type { Config } from './config';
import { ChangeBus } from './changes';
import { IdempotencyCache } from './idempotency';
import { randomPin, scryptPinHasher } from './pin-hasher';
import { PrinterService } from './printer';
import { buildOpenApi, routes } from './routes';
import { SqliteRepository } from './sqlite-repository';

export const VERSION: string = pkg.version;

const ok = (data: unknown) => ({ success: true, data, meta: null, errors: null });
const fail = (code: PosErrorCode, message: string, field?: string) => ({
  success: false,
  data: null,
  meta: null,
  errors: [{ code, message, ...(field ? { field } : {}) }],
});

function docsHtml(): string {
  const rows = routes
    .map(
      (r) =>
        `<tr><td><code>${r.method}</code></td><td><code>/api/v1${r.path}</code></td><td>${r.summary}</td></tr>`,
    )
    .join('');
  return `<!doctype html><meta charset="utf-8"><title>MockPOS API</title>
<style>body{font:14px system-ui;margin:2rem auto;max-width:900px}td{padding:4px 12px 4px 0;vertical-align:top}</style>
<h1>MockPOS API v${VERSION}</h1>
<p>All responses use <code>{ success, data, errors }</code>. Authenticate with <code>POST /api/v1/auth/login</code> and send
<code>Authorization: Bearer &lt;token&gt;</code>. Machine-readable spec: <a href="/api/v1/openapi.json">openapi.json</a>.</p>
<table>${rows}</table>`;
}

export async function buildApp(config: Config, repo?: Repository): Promise<FastifyInstance> {
  const production = config.nodeEnv === 'production';
  const app = Fastify({
    logger: config.nodeEnv === 'test' ? false : { level: config.logLevel },
    trustProxy: production,
    bodyLimit: 1024 * 1024,
  });

  const store: Repository = repo ?? new SqliteRepository(config.databasePath);
  const bus = new ChangeBus();
  const printer = new PrinterService(!production);
  const idempotency = new IdempotencyCache<{ status: number; body: unknown }>();
  const makeEngine = (actor: Actor | null) =>
    new PosEngine({
      repo: store,
      hasher: scryptPinHasher,
      defaultTimezone: config.defaultTimezone,
      actor: () => actor,
    });

  // First-run bootstrap: demo data for dev/staging, or a single manager for real deployments.
  const generatedPin = !config.seedDemo && !config.seedManagerPin ? randomPin() : undefined;
  const seeded = await makeEngine(null).seedIfEmpty({
    timezone: config.defaultTimezone,
    staff: config.seedDemo
      ? DEMO_STAFF
      : [
          {
            name: 'Manager',
            role: 'manager',
            pin: config.seedManagerPin ?? (generatedPin as string),
          },
        ],
  });
  if (seeded && generatedPin) {
    app.log.warn(
      `First run: created manager "Manager" with PIN ${generatedPin}. Change it in Settings > Staff.`,
    );
  }

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        // Staging is often reached over plain http on a LAN; upgrading subresources would break it.
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(cors, {
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : !production,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(rateLimit, {
    max: config.globalRateLimit,
    timeWindow: '1 minute',
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Too many requests. Try again in ${ctx.after}.`,
    }),
  });
  await app.register(jwt, { secret: config.jwtSecret, sign: { expiresIn: config.tokenTtl } });

  async function authenticate(req: FastifyRequest): Promise<Actor> {
    let sub: string;
    try {
      ({ sub } = await req.jwtVerify<{ sub: string }>());
    } catch {
      throw new PosError('UNAUTHORIZED', 'Session expired or invalid. Sign in again.');
    }
    // Re-read staff on every request so deactivation and role changes apply immediately.
    const staff = await store.staff.get(sub);
    if (!staff || !staff.active) throw new PosError('UNAUTHORIZED', 'Account is no longer active');
    return { id: staff.id, name: staff.name, role: staff.role };
  }

  app.get('/api/v1/health', async () => {
    await store.getSettings();
    return ok({
      status: 'ok',
      version: VERSION,
      environment: config.environment,
      time: new Date().toISOString(),
    });
  });
  app.get('/api/v1/openapi.json', async () => buildOpenApi(VERSION));
  app.get('/api/v1/docs', async (_req, reply) => reply.type('text/html').send(docsHtml()));

  // Long-poll: clients hold this open and refetch when the sequence moves (works on every platform).
  app.get('/api/v1/changes', async (req) => {
    await authenticate(req);
    const q = (req.query ?? {}) as { since?: string; wait?: string };
    const since = q.since === undefined ? NaN : Number(q.since);
    if (!Number.isInteger(since)) return ok({ seq: bus.current });
    const waitMs = Math.min(Math.max(Number(q.wait) || 0, 0), 30) * 1000;
    const gone = new AbortController();
    req.raw.on('close', () => gone.abort());
    return ok({ seq: await bus.wait(since, waitMs, gone.signal) });
  });
  app.addHook('preClose', async () => bus.release());

  for (const r of routes) {
    app.route({
      method: r.method,
      url: `/api/v1${r.path}`,
      config:
        r.rateLimit === 'login'
          ? { rateLimit: { max: config.loginRateLimit, timeWindow: '1 minute' } }
          : undefined,
      handler: async (req, reply) => {
        const actor = r.auth === false ? null : await authenticate(req);
        const run = async () => ({
          status: r.status ?? 200,
          body: ok(
            await r.handler({
              engine: makeEngine(actor),
              body: req.body,
              params: (req.params ?? {}) as Record<string, string>,
              query: (req.query ?? {}) as Record<string, string | undefined>,
              signToken: (staffId) => app.jwt.sign({ sub: staffId }),
              printer,
            }),
          ),
        });

        const mutating = r.method !== 'GET' && r.auth !== false;
        const header = req.headers['idempotency-key'];
        const key =
          mutating &&
          actor &&
          typeof header === 'string' &&
          header.length > 0 &&
          header.length <= 100
            ? `${actor.id}:${r.method}:${req.url}:${header}`
            : undefined;

        const earlier = key ? idempotency.get(key) : undefined;
        let outcome: { status: number; body: unknown };
        if (earlier) {
          reply.header('Idempotent-Replay', 'true');
          outcome = await earlier;
        } else {
          const pending = run();
          if (key) idempotency.set(key, pending);
          outcome = await pending;
          if (mutating) bus.bump();
        }
        reply.code(outcome.status);
        return outcome.body;
      },
    });
  }

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof PosError)
      return reply.code(err.status).send(fail(err.code, err.message, err.field));
    if (err.statusCode === 429) return reply.code(429).send(fail('RATE_LIMITED', err.message));
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      return reply.code(400).send(fail('VALIDATION_ERROR', 'Malformed request'));
    }
    req.log.error(err);
    return reply.code(500).send(fail('INTERNAL_ERROR', 'Something went wrong'));
  });

  const webDir = config.webDir ? resolve(config.webDir) : '';
  const hasWeb = !!webDir && existsSync(resolve(webDir, 'index.html'));
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: webDir,
      setHeaders: (reply, path) => {
        reply.header(
          'Cache-Control',
          path.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
        );
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    if (hasWeb && req.method === 'GET' && !req.url.startsWith('/api/')) {
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    }
    return reply.code(404).send(fail('NOT_FOUND', 'Route not found'));
  });

  app.addHook('onClose', async () => {
    if (!repo && store instanceof SqliteRepository) store.close();
  });

  return app;
}
