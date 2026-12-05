import type { z } from 'zod';

export class Problem extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly issues?: unknown) { super(message); }
}
export function check(ok: unknown, status: number, code: string, message: string): asserts ok {
  if (!ok) throw new Problem(status, code, message);
}
export function read<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new Problem(400, 'INVALID_INPUT', 'Request data did not match the expected format',
    result.error.issues.map(i => ({ path: i.path.map(String), code: i.code })));
  return result.data;
}
export const missing = () => new Problem(404, 'NOT_FOUND', 'Record not found');
export const conflict = (message: string) => new Problem(409, 'CONFLICT', message);
