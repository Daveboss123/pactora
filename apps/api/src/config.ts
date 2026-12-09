import { z } from 'zod';

export const realmPath = z.string().regex(/^gno\.land\/r\/(?:[a-z][a-z0-9_]*\/)+pactora(?:\/v[0-9]+)?$/);
const optional = z.preprocess(value => value === '' ? undefined : value, z.string().min(1).optional());
const schema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  HOST: z.string().default('127.0.0.1'), PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_ORIGIN: z.url(), DATABASE_URL: z.url().refine(v => /^postgres(?:ql)?:/.test(v)),
  AUTH_SECRET: z.string().min(32), DOCUMENT_SECRET: z.string().min(32),
  DEV_MAIL_DIR: optional, SMTP_URL: optional, MAIL_FROM: optional, LOCAL_DOCUMENT_DIR: optional,
  S3_BUCKET: optional, S3_REGION: optional, S3_ENDPOINT: optional,
  AWS_REGION: optional, AWS_ENDPOINT_URL_S3: optional, CRON_SECRET: optional,
  GNO_CHAIN_ID: z.enum(['dev', 'onyx-1']), GNO_RPC_URL: z.url(), GNO_REALM_PATH: realmPath,
  GNO_START_HEIGHT: z.coerce.number().int().positive(), GNO_INDEXER_URL: optional,
  POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(60000).default(2500),
  INTENT_TTL_SECONDS: z.coerce.number().int().min(5).max(1800).default(600),
  SUPPORT_EMAILS: z.string().default('').transform(s=>s.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)).pipe(z.array(z.email()).max(20))
});

export type Config = z.infer<typeof schema>;

export function config(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid environment settings: ${parsed.error.issues.map(e => e.path.join('.')).join(', ')}`);
  const parsedData = parsed.data;
  // The Neon Vercel integration supplies AWS_* names for its S3-compatible
  // bucket. Accept those directly so the deployment does not duplicate values.
  const c: Config = {...parsedData,
    S3_REGION: parsedData.S3_REGION ?? parsedData.AWS_REGION,
    S3_ENDPOINT: parsedData.S3_ENDPOINT ?? parsedData.AWS_ENDPOINT_URL_S3};
  const rpc = new URL(c.GNO_RPC_URL);
  const origin = new URL(c.APP_ORIGIN);
  if (origin.origin !== c.APP_ORIGIN || !['http:', 'https:'].includes(origin.protocol)) throw new Error('APP_ORIGIN must be a single HTTP(S) origin, without a trailing slash');
  if (c.DOCUMENT_SECRET === c.AUTH_SECRET) throw new Error('Use distinct auth and document secrets');
  if (rpc.username || rpc.password || rpc.search || rpc.hash || rpc.pathname !== '/' || !['http:', 'https:'].includes(rpc.protocol)) throw new Error('GNO_RPC_URL must be an HTTP(S) origin');
  if (c.GNO_CHAIN_ID === 'onyx-1' && (rpc.protocol !== 'https:' || c.GNO_REALM_PATH.startsWith('gno.land/r/dev/'))) throw new Error('Onyx needs HTTPS and a non-dev deployed realm');
  if (c.SMTP_URL && (!/^smtps?:\/\//.test(c.SMTP_URL) || !c.MAIL_FROM)) throw new Error('SMTP_URL requires MAIL_FROM');
  if (c.S3_BUCKET && !c.S3_REGION) throw new Error('S3_BUCKET requires S3_REGION');
  if (!c.S3_BUCKET && !c.LOCAL_DOCUMENT_DIR) throw new Error('Configure a document store');
  if (!c.SMTP_URL && !c.DEV_MAIL_DIR && c.NODE_ENV !== 'test') throw new Error('Configure verification email delivery');
  if (c.NODE_ENV === 'production' && (origin.protocol !== 'https:' || !c.S3_BUCKET || !c.SMTP_URL || c.DEV_MAIL_DIR || (c.S3_ENDPOINT && !c.S3_ENDPOINT.startsWith('https://')))) throw new Error('Production requires HTTPS, private object storage and SMTP; development mail is disallowed');
  return c;
}
