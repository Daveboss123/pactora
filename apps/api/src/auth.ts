import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { betterAuth } from 'better-auth';
import { fromNodeHeaders } from 'better-auth/node';
import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from './config.js';
import { check, read } from './errors.js';

export type Mail = (message: {to: string; subject: string; text: string}) => Promise<void>;
export type Identity = { id: string; email: string; name: string };
const basePath = '/api/v1/auth';

/** Builds the SMTP transport from `SMTP_URL`, or throws with an actionable message. */
export function smtpTransport(c: Config) {
  if (!c.SMTP_URL) throw new Error('SMTP_URL is not set');
  if (!c.MAIL_FROM) throw new Error('MAIL_FROM is required when SMTP_URL is set (for example "Pactora <no-reply@example.com>")');
  const url = new URL(c.SMTP_URL);
  if (url.protocol !== 'smtp:' && url.protocol !== 'smtps:') {
    throw new Error('SMTP_URL must start with smtp:// (STARTTLS) or smtps:// (implicit TLS)');
  }
  return nodemailer.createTransport({
    host: url.hostname,
    port: Number(url.port || (url.protocol === 'smtps:' ? '465' : '587')),
    secure: url.protocol === 'smtps:',
    requireTLS: url.protocol === 'smtp:',
    auth: url.username ? {user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password)} : undefined,
    tls: {minVersion: 'TLSv1.2'},
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000
  });
}

/** Checks the SMTP credentials and connection. Used at startup and by `scripts/mail-check.mjs`. */
export async function verifyMail(c: Config) {
  const transport = smtpTransport(c);
  try { await transport.verify(); }
  finally { transport.close(); }
}

export function mailer(c: Config): Mail {
  if (c.SMTP_URL) {
    const smtp = smtpTransport(c);
    const from = c.MAIL_FROM!;
    return async message => { await smtp.sendMail({ ...message, from }); };
  }
  if (c.NODE_ENV === 'production') {
    throw new Error('SMTP_URL and MAIL_FROM must be set in production; the local mail drop is development-only');
  }
  return async message => {
    if (!c.DEV_MAIL_DIR) throw new Error('Configure SMTP_URL and MAIL_FROM, or DEV_MAIL_DIR in development');
    const dir = resolve(c.DEV_MAIL_DIR);
    await mkdir(dir, {recursive: true, mode: 0o700});
    await writeFile(resolve(dir, `${randomUUID()}.json`), JSON.stringify(message), {flag: 'wx', mode: 0o600});
  };
}

export function identityProvider(pool: Pool, c: Config, send: Mail) {
  // Authentication links contain credentials. Never log the mail or the error payload.
  const link = async (to: string, subject: string, url: string) => {
    try {
      // Await delivery: a serverless invocation can be frozen as soon as the
      // response is sent, so a fire-and-forget send may never leave the process.
      await send({to, subject, text: `${subject}: ${url}`});
    } catch (error) {
      // Codes only: the message body contains a single-use token and must never reach a log.
      console.error('Authentication email delivery failed', {code: (error as {code?: string}).code ?? 'UNKNOWN'});
    }
  };
  return betterAuth({
    database: pool, appName: 'Pactora', baseURL: c.APP_ORIGIN, basePath, secret: c.AUTH_SECRET,
    trustedOrigins: [c.APP_ORIGIN], logger: { disabled: true },
    emailAndPassword: { enabled: true, autoSignIn: false, requireEmailVerification: true,
      minPasswordLength: 12, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: async ({user, url}) => link(user.email, 'Reset your Pactora password', url) },
    emailVerification: { sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: false, expiresIn: 1800,
      sendVerificationEmail: async ({user, url}) => link(user.email, 'Verify your Pactora email', url) },
    session: {expiresIn: 60 * 60 * 24, updateAge: 60 * 60},
    advanced: {useSecureCookies: c.APP_ORIGIN.startsWith('https:')}
  });
}

const email = z.email().max(254).transform(x => x.toLowerCase());
const label = z.string().trim().min(1).max(100).refine(s => s.isWellFormed() && !s.includes('\0'));
const password = z.string().min(12).max(128);
const postAuth: Record<string, z.ZodType> = Object.freeze({
  'sign-up/email': z.strictObject({email, password, name: label}),
  'sign-in/email': z.strictObject({email, password: z.string().min(1).max(128)}),
  'sign-out': z.strictObject({}),
  'send-verification-email': z.strictObject({email}),
  'request-password-reset': z.strictObject({email,redirectTo:z.string().regex(/^\/(?!\/)[A-Za-z0-9/_-]{0,127}$/).default('/')}),
  'reset-password': z.strictObject({token: z.string().min(1).max(2048), newPassword: password}),
  'update-user': z.strictObject({name: label})
});

export type Auth = ReturnType<typeof identityProvider>;
export async function memberIdentity(auth: Auth, request: FastifyRequest): Promise<Identity> {
  const session = await auth.api.getSession({headers: fromNodeHeaders(request.headers)});
  check(session?.user.emailVerified, 401, 'AUTH_REQUIRED', 'A verified account session is required');
  return {id: session.user.id, email: session.user.email.toLowerCase(), name: session.user.name};
}

export function authRoutes(app: FastifyInstance, auth: Auth, c: Config) {
  app.route({method: ['GET','POST'], url: `${basePath}/*`, config: {rateLimit: {max: 20, timeWindow: 60_000}},
    async handler(request, reply) {
      const url = new URL(request.url, c.APP_ORIGIN);
      check(url.origin === c.APP_ORIGIN, 400, 'BAD_ORIGIN', 'Invalid request origin');
      const operation = url.pathname.slice(basePath.length + 1);
      const schema = Object.hasOwn(postAuth, operation) ? postAuth[operation] : undefined;
      const headers = fromNodeHeaders(request.headers);
      headers.delete('content-length');
      let body: string | undefined;
      if (request.method === 'POST') {
        check(schema, 404, 'NOT_FOUND', 'Authentication route not found');
        body = JSON.stringify(read(schema, request.body ?? {}));
        headers.set('content-type', 'application/json');
      } else check(operation === 'verify-email' || /^reset-password\/[\w-]{1,256}$/.test(operation), 404, 'NOT_FOUND', 'Authentication route not found');
      const result = await auth.handler(new Request(url, {method: request.method, headers, body}));
      const cookies = result.headers.getSetCookie();
      if (cookies.length) reply.header('set-cookie', cookies);
      for (const key of ['content-type', 'location', 'retry-after']) {
        const value = result.headers.get(key);
        if (value) reply.header(key, value);
      }
      reply.code(result.status);
      if (result.ok && (operation === 'sign-in/email' || operation === 'sign-up/email') && result.headers.get('content-type')?.includes('application/json')) {
        // Send the signed, HttpOnly cookie, not a copy of the raw session token in a JSON body.
        const {token: _token, ...safe} = await result.json() as Record<string, unknown>;
        return reply.send(safe);
      }
      return reply.send(result.body ? await result.text() : undefined);
    }
  });
}
