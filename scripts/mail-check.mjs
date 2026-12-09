// Verifies the configured SMTP transport; sends one message only if given an address.
// Usage: node --env-file=.env scripts/mail-check.mjs you@example.com
//        node --env-file=.env scripts/mail-check.mjs --verify-only
// Never prints credentials, tokens, or raw SMTP replies.
import { config } from '../dist/apps/api/src/config.js';
import { smtpTransport } from '../dist/apps/api/src/auth.js';

const [recipient, ...extra] = process.argv.slice(2);
const verifyOnly = recipient === '--verify-only';
if (extra.length || (!verifyOnly && !/^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$/.test(recipient ?? ''))) {
  console.error('Usage: node --env-file=.env scripts/mail-check.mjs --verify-only | you@example.com');
  process.exit(2);
}

let phase = 'configuration';
let transport;
try {
  const c = config();
  transport = smtpTransport(c);
  phase = 'verification';
  await transport.verify();
  console.log('SMTP connection and credentials: OK');
  if (!verifyOnly) {
    phase = 'sending';
    await transport.sendMail({ from: c.MAIL_FROM, to: recipient, subject: 'Pactora mail check', text: 'Pactora SMTP test. No action required.' });
    console.log('SMTP server accepted the test message. Check the recipient’s inbox to confirm delivery.');
  }
} catch (error) {
  const code = /^[A-Z0-9_]{1,32}$/.test(error?.code ?? '') ? error.code : 'UNKNOWN';
  console.error(`SMTP ${phase} failed`, { code, responseCode: Number.isInteger(error?.responseCode) ? error.responseCode : undefined });
  console.error('Check SMTP_URL, MAIL_FROM, and whether the sender account requires an app password.');
  process.exitCode = 1;
} finally {
  transport?.close();
}
