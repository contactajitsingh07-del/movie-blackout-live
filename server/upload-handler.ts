import { randomUUID } from 'node:crypto';
import { readLimited, validateImage } from './image-validation.js';

// POST /api/upload-image[?gameId=...]
// Body: raw image bytes. Header: Authorization: Bearer <host access token>.
//
// 1. Verifies the caller is a signed-in, non-anonymous user (a host).
// 2. If gameId is given, verifies the host owns that game and it hasn't started.
// 3. Validates the bytes (type sniffing, size, dimensions).
// 4. Writes to the `meme-images` bucket with the service-role key, which never
//    leaves the server.

type Env = { supabaseUrl: string; serviceKey: string };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// Best-effort per-instance limiter; the storage bucket also enforces size/MIME.
const recent = new Map<string, number[]>();
function allow(userId: string, max = 30, windowMs = 60 * 60 * 1000) {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  recent.set(userId, list);
  return true;
}

// New-style secret keys (sb_secret_…) go only in the `apikey` header; legacy
// service_role JWTs (eyJ…) are also sent as a Bearer token.
function adminHeaders(key: string): Record<string, string> {
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

export function readEnv(): Env | null {
  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return { supabaseUrl: supabaseUrl.replace(/\/$/, ''), serviceKey };
}

export async function handleUpload(req: Request, env: Env | null = readEnv()): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
  if (!env) return json(500, { error: 'Image uploads are not configured on the server.' });

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Sign in as a host to upload images.' });

  const userRes = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env.serviceKey },
  });
  if (!userRes.ok) return json(401, { error: 'Your session expired. Sign in again.' });
  const user = (await userRes.json()) as { id?: string; is_anonymous?: boolean };
  if (!user.id || user.is_anonymous) return json(403, { error: 'Only hosts can upload images.' });
  if (!allow(user.id)) return json(429, { error: 'Too many uploads. Try again later.' });

  const gameId = new URL(req.url).searchParams.get('gameId');
  if (gameId) {
    if (!/^[0-9a-f-]{36}$/.test(gameId)) return json(400, { error: 'Invalid game.' });
    const g = await fetch(`${env.supabaseUrl}/rest/v1/games?id=eq.${gameId}&select=host_id,status`, {
      headers: adminHeaders(env.serviceKey),
    });
    const rows = (await g.json().catch(() => [])) as { host_id: string; status: string }[];
    if (!g.ok || rows[0]?.host_id !== user.id) return json(404, { error: 'Game not found.' });
    if (!['draft', 'lobby'].includes(rows[0]!.status)) return json(409, { error: 'This game has started; its images are locked.' });
  }

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > 2 * 1024 * 1024) return json(413, { error: 'Images must be 2 MB or smaller.' });
  const bytes = await readLimited(req.body);
  if (!bytes) return json(413, { error: 'Images must be 2 MB or smaller.' });
  const v = validateImage(bytes);
  if (!v.ok) return json(v.status, { error: v.error });

  const path = `${user.id}/${randomUUID()}.${v.type.ext}`;
  const put = await fetch(`${env.supabaseUrl}/storage/v1/object/meme-images/${path}`, {
    method: 'POST',
    headers: {
      ...adminHeaders(env.serviceKey),
      'content-type': v.type.mime,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-upsert': 'false',
    },
    body: new Blob([bytes.slice()], { type: v.type.mime }),
  });
  if (!put.ok) return json(502, { error: 'Storage rejected the upload. Try again.' });
  return json(201, { path, width: v.width, height: v.height, contentType: v.type.mime });
}
