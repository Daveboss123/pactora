import { createHash, randomBytes } from 'node:crypto';

export function sha256(value: string | Buffer) { return createHash('sha256').update(value).digest('hex'); }
export function id() { return randomBytes(16).toString('hex'); }
export function token() { return randomBytes(32).toString('base64url'); }

// Pactora canonical JSON v1. All business amounts are decimal strings; integer
// structural counters are allowed. Keys are fixed by strict API schemas.
export function canonical(input: unknown): string {
  if (typeof input === 'string') {
    if (!input.isWellFormed() || input.includes('\0')) throw new TypeError('Invalid Unicode');
    return JSON.stringify(input.normalize('NFC'));
  }
  if (input === null || typeof input === 'boolean') return JSON.stringify(input);
  if (typeof input === 'number' && Number.isSafeInteger(input) && !Object.is(input, -0)) return String(input);
  if (Array.isArray(input)) return `[${input.map(canonical).join(',')}]`;
  if (typeof input === 'object' && input && Object.getPrototypeOf(input) === Object.prototype) {
    const values = Object.entries(input).filter(([,v]) => v !== undefined);
    if (values.some(([k]) => !/^[A-Za-z0-9_-]+$/.test(k))) throw new TypeError('Invalid canonical property');
    return `{${values.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  throw new TypeError('Unsupported canonical value');
}

export function commit(type: string, recordId: string, version: number, body: unknown, salt = randomBytes(32).toString('hex')) {
  if (!/^[a-f0-9]{64}$/.test(salt)) throw new TypeError('Invalid commitment nonce');
  const serialized = canonical(body);
  const commitment = sha256(canonical({ schema: 'pactora-commit-v1', type, id: recordId, version, bodySha256: sha256(serialized), salt }));
  return { serialized, commitment, salt };
}
