/**
 * Application settings. The same keys, defaults and profiles as the Spring backend's
 * application.yml / application-local.yml / application-test.yml, so deployments keep their values.
 *
 * Sources, lowest to highest precedence:
 *   1. defaults below (application.yml)
 *   2. the active profile (`local` by default; `DRIVEHUB_PROFILE` or `SPRING_PROFILES_ACTIVE`)
 *   3. environment variables, Spring "relaxed binding" style: drivehub.auth.otp.fixed-code ->
 *      DRIVEHUB_AUTH_OTP_FIXEDCODE (DRIVEHUB_AUTH_OTP_FIXED_CODE works too). Lists are comma separated.
 *      The placeholders application.yml used are honoured as well: DRIVEHUB_JWT_SECRET, DRIVEHUB_PII_KEY.
 *   4. command-line arguments: --drivehub.seed.reset-on-start=true
 */
import { Duration } from '@js-joda/core';

export interface PayHereProps {
  merchantId: string;
  merchantSecret: string;
  sandbox: boolean;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
}

export interface AppConfig {
  profile: string;
  server: { port: number };
  database: { url: string };
  zone: string;
  api: { basePath: string };
  cors: { allowedOrigins: string[] };
  auth: {
    jwtSecret: string;
    issuer: string;
    accessTokenTtl: Duration;
    refreshTokenTtl: Duration;
    cookieSecure: boolean;
    demoAccounts: boolean;
    otp: { fixedCode: string; ttl: Duration; maxAttempts: number; maxPerWindow: number; window: Duration };
  };
  pii: { key: string };
  sms: { gateway: string };
  notifications: { pollInterval: Duration; keepSentCodes: boolean };
  jobs: { enabled: boolean };
  privacy: { deletionGrace: Duration };
  rateLimit: { enabled: boolean; authPerMinute: number; publicWritesPerMinute: number; apiPerMinute: number; trustForwardedFor: boolean };
  devTools: boolean;
  payments: { gateway: string; payhere: PayHereProps };
  seed: { enabled: boolean; resetOnStart: boolean };
  logging: { debug: boolean };
}

type Raw = Record<string, unknown>;

/** application.yml (plus the record defaults of the @ConfigurationProperties classes). */
const DEFAULTS: Raw = {
  'server.port': '8080',
  'database.url': 'postgresql://drivehub_app:drivehub_local@localhost:5433/drivehub',
  'drivehub.zone': 'Asia/Colombo',
  'drivehub.api.base-path': '/api/v1',
  'drivehub.cors.allowed-origins': '',
  'drivehub.auth.jwt-secret': '',
  'drivehub.auth.issuer': 'drivehub-api',
  'drivehub.auth.access-token-ttl': '15m',
  'drivehub.auth.refresh-token-ttl': '30d',
  'drivehub.auth.cookie-secure': 'true',
  'drivehub.auth.demo-accounts': 'false',
  'drivehub.auth.otp.fixed-code': '',
  'drivehub.auth.otp.ttl': '5m',
  'drivehub.auth.otp.max-attempts': '5',
  'drivehub.auth.otp.max-per-window': '3',
  'drivehub.auth.otp.window': '10m',
  'drivehub.pii.key': '',
  'drivehub.sms.gateway': 'log',
  'drivehub.notifications.poll-interval': '10s',
  'drivehub.notifications.keep-sent-codes': 'false',
  'drivehub.jobs.enabled': 'true',
  'drivehub.privacy.deletion-grace': 'P7D',
  'drivehub.rate-limit.enabled': 'true',
  'drivehub.rate-limit.auth-per-minute': '30',
  'drivehub.rate-limit.public-writes-per-minute': '10',
  'drivehub.rate-limit.api-per-minute': '600',
  'drivehub.rate-limit.trust-forwarded-for': 'false',
  'drivehub.dev-tools': 'false',
  'drivehub.payments.gateway': 'local',
  'drivehub.payments.payhere.merchant-id': '',
  'drivehub.payments.payhere.merchant-secret': '',
  'drivehub.payments.payhere.sandbox': 'false',
  'drivehub.payments.payhere.return-url': '',
  'drivehub.payments.payhere.cancel-url': '',
  'drivehub.payments.payhere.notify-url': '',
  'drivehub.seed.enabled': 'false',
  'drivehub.seed.reset-on-start': 'false',
  'logging.debug': 'false',
};

/** application-local.yml */
const LOCAL: Raw = {
  'drivehub.auth.jwt-secret': 'local-development-secret-change-me-0123456789',
  'drivehub.auth.cookie-secure': 'false',
  'drivehub.auth.demo-accounts': 'true',
  'drivehub.auth.otp.fixed-code': '246810',
  'drivehub.auth.otp.max-per-window': '20',
  'drivehub.pii.key': 'bG9jYWwtZGV2LW5pYy1rZXktMzItYnl0ZXMtbG9uZyE=',
  'drivehub.dev-tools': 'true',
  'drivehub.notifications.keep-sent-codes': 'true',
  'drivehub.rate-limit.auth-per-minute': '120',
  'drivehub.cors.allowed-origins': 'http://localhost:3000',
  'drivehub.seed.enabled': 'true',
  'drivehub.seed.reset-on-start': 'false',
  'logging.debug': 'true',
};

/** application-test.yml */
const TEST: Raw = {
  'drivehub.auth.jwt-secret': 'test-secret-test-secret-test-secret-0123456789',
  'drivehub.auth.cookie-secure': 'false',
  'drivehub.auth.otp.fixed-code': '246810',
  'drivehub.pii.key': 'dGVzdC1uaWMta2V5LXRlc3QtbmljLWtleS0zMmJ5dGU=',
  'drivehub.jobs.enabled': 'false',
  'drivehub.rate-limit.enabled': 'false',
  'drivehub.dev-tools': 'true',
};

const PROFILES: Record<string, Raw> = { local: LOCAL, test: TEST };

/** Spring's relaxed environment variable name for a property key. */
function envName(key: string): string {
  return key.replace(/-/g, '').replace(/\./g, '_').toUpperCase();
}

/** The friendlier form with underscores between words: DRIVEHUB_AUTH_OTP_FIXED_CODE. */
function envNameWords(key: string): string {
  return key.replace(/[-.]/g, '_').toUpperCase();
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv.slice(2), overrides: Raw = {}): AppConfig {
  const profile = String(overrides['profile'] ?? env.DRIVEHUB_PROFILE ?? env.SPRING_PROFILES_ACTIVE ?? 'local').split(',')[0].trim();
  const raw: Raw = { ...DEFAULTS, ...(PROFILES[profile] ?? {}) };

  for (const key of Object.keys(DEFAULTS)) {
    const v = env[envName(key)] ?? env[envNameWords(key)];
    if (v !== undefined) raw[key] = v;
  }
  // Placeholders used in application.yml, and the usual names for the database and port.
  if (env.DRIVEHUB_JWT_SECRET !== undefined) raw['drivehub.auth.jwt-secret'] = env.DRIVEHUB_JWT_SECRET;
  if (env.DRIVEHUB_PII_KEY !== undefined) raw['drivehub.pii.key'] = env.DRIVEHUB_PII_KEY;
  if (env.DATABASE_URL !== undefined) raw['database.url'] = env.DATABASE_URL;
  if (env.PORT !== undefined) raw['server.port'] = env.PORT;

  for (const arg of argv) {
    const m = /^--([a-z0-9.-]+)=(.*)$/i.exec(arg);
    if (m && m[1] in DEFAULTS) raw[m[1]] = m[2];
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (k !== 'profile') raw[k] = v;
  }

  const s = (k: string) => String(raw[k] ?? '');
  const b = (k: string) => parseBool(k, s(k));
  const n = (k: string) => parseInteger(k, s(k));
  const d = (k: string) => parseDuration(k, s(k));
  const list = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as string[]) : s(k).split(',').map((x) => x.trim()).filter(Boolean));

  return {
    profile,
    server: { port: n('server.port') },
    database: { url: s('database.url') },
    zone: s('drivehub.zone'),
    api: { basePath: s('drivehub.api.base-path') },
    cors: { allowedOrigins: list('drivehub.cors.allowed-origins') },
    auth: {
      jwtSecret: s('drivehub.auth.jwt-secret'),
      issuer: s('drivehub.auth.issuer'),
      accessTokenTtl: d('drivehub.auth.access-token-ttl'),
      refreshTokenTtl: d('drivehub.auth.refresh-token-ttl'),
      cookieSecure: b('drivehub.auth.cookie-secure'),
      demoAccounts: b('drivehub.auth.demo-accounts'),
      otp: {
        fixedCode: s('drivehub.auth.otp.fixed-code'),
        ttl: d('drivehub.auth.otp.ttl'),
        maxAttempts: n('drivehub.auth.otp.max-attempts'),
        maxPerWindow: n('drivehub.auth.otp.max-per-window'),
        window: d('drivehub.auth.otp.window'),
      },
    },
    pii: { key: s('drivehub.pii.key') },
    sms: { gateway: s('drivehub.sms.gateway') },
    notifications: { pollInterval: d('drivehub.notifications.poll-interval'), keepSentCodes: b('drivehub.notifications.keep-sent-codes') },
    jobs: { enabled: b('drivehub.jobs.enabled') },
    privacy: { deletionGrace: d('drivehub.privacy.deletion-grace') },
    rateLimit: {
      enabled: b('drivehub.rate-limit.enabled'),
      authPerMinute: n('drivehub.rate-limit.auth-per-minute'),
      publicWritesPerMinute: n('drivehub.rate-limit.public-writes-per-minute'),
      apiPerMinute: n('drivehub.rate-limit.api-per-minute'),
      trustForwardedFor: b('drivehub.rate-limit.trust-forwarded-for'),
    },
    devTools: b('drivehub.dev-tools'),
    payments: {
      gateway: s('drivehub.payments.gateway'),
      payhere: {
        merchantId: s('drivehub.payments.payhere.merchant-id'),
        merchantSecret: s('drivehub.payments.payhere.merchant-secret'),
        sandbox: b('drivehub.payments.payhere.sandbox'),
        returnUrl: s('drivehub.payments.payhere.return-url'),
        cancelUrl: s('drivehub.payments.payhere.cancel-url'),
        notifyUrl: s('drivehub.payments.payhere.notify-url'),
      },
    },
    seed: { enabled: b('drivehub.seed.enabled'), resetOnStart: b('drivehub.seed.reset-on-start') },
    logging: { debug: b('logging.debug') },
  };
}

function parseBool(key: string, v: string): boolean {
  const x = v.trim().toLowerCase();
  if (x === 'true') return true;
  if (x === 'false' || x === '') return false;
  throw new Error(`${key} must be true or false, not '${v}'`);
}

function parseInteger(key: string, v: string): number {
  if (!/^-?\d+$/.test(v.trim())) throw new Error(`${key} must be a whole number, not '${v}'`);
  return Number(v.trim());
}

/** Spring Boot duration syntax: 15m, 30d, 10s, 500ms, 2h, or ISO-8601 (P7D, PT15M). Plain numbers are milliseconds. */
export function parseDuration(key: string, v: string): Duration {
  const x = v.trim();
  const simple = /^([-+]?\d+)(ns|us|ms|s|m|h|d)?$/i.exec(x);
  if (simple) {
    const amount = Number(simple[1]);
    switch ((simple[2] ?? 'ms').toLowerCase()) {
      case 'ns': return Duration.ofNanos(amount);
      case 'us': return Duration.ofNanos(amount * 1000);
      case 'ms': return Duration.ofMillis(amount);
      case 's': return Duration.ofSeconds(amount);
      case 'm': return Duration.ofMinutes(amount);
      case 'h': return Duration.ofHours(amount);
      case 'd': return Duration.ofDays(amount);
    }
  }
  try {
    return Duration.parse(x.toUpperCase());
  } catch {
    throw new Error(`${key} is not a duration: '${v}'`);
  }
}
