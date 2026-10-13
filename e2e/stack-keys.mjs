// Deterministic keys for the local e2e stack (never used outside tests).
import { createHmac } from 'node:crypto';

export const STACK_SECRET = 'local-stack-jwt-secret-at-least-32-characters-long';
export const STACK_URL = `http://localhost:${process.env.STACK_PORT ?? 54321}`;

function sign(payload) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64(payload);
  return `${head}.${body}.${createHmac('sha256', STACK_SECRET).update(`${head}.${body}`).digest('base64url')}`;
}

const iat = 1_700_000_000;
const exp = iat + 20 * 365 * 86400;
export const STACK_ANON_KEY = sign({ role: 'anon', iss: 'supabase', iat, exp });
export const STACK_SERVICE_KEY = sign({ role: 'service_role', iss: 'supabase', iat, exp });
