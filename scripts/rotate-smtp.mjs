// Rotate the hosted SMTP app password without printing it.
//
// Usage: node scripts/rotate-smtp.mjs <password-file> <smtp-user>
//
// The password file holds one line (for Google app passwords: 16 letters,
// spaces ignored). The value is piped to the Vercel CLI on stdin, so it never
// appears in the command line, shell history or this script's output.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const [source, user] = process.argv.slice(2);
if (!source || !user) {
  console.error('Usage: node scripts/rotate-smtp.mjs <password-file> <smtp-user>');
  process.exit(2);
}

const secret = readFileSync(resolve(source), 'utf8').replace(/\s+/g, '');
if (!/^[A-Za-z0-9]{16}$/.test(secret)) {
  console.error('Expected a 16-character Google app password (spaces are ignored).');
  process.exit(2);
}

const host = process.env.SMTP_HOST ?? 'smtp.gmail.com';
const port = process.env.SMTP_PORT ?? '465';
const smtp = new URL(`${port === '465' ? 'smtps' : 'smtp'}://${host}:${port}`);
smtp.username = user;
smtp.password = secret;

const result = spawnSync(
  'npx.cmd --yes vercel env add SMTP_URL --environment production --force --yes --sensitive',
  { cwd: resolve('apps/web'), input: `${smtp.href}\n`, encoding: 'utf8', shell: true }
);

if (result.error) {
  console.error('Could not run the Vercel CLI:', result.error.code ?? result.error.name);
  process.exit(1);
}
if (result.status !== 0) {
  const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ');
  console.error('Vercel CLI failed:', detail);
  process.exit(1);
}
console.log('SMTP_URL updated for production. Redeploy the project so the function picks it up.');
