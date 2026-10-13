import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLimited, sniffImageType, validateImage } from '../../server/image-validation';
import { handleUpload } from '../../server/upload-handler';

const webp = new Uint8Array(readFileSync(resolve(__dirname, '../../public/assets/memes/case-01.webp')));

// Minimal valid PNG header with given dimensions (IHDR), enough for sniffing/sizing.
function pngHeader(w: number, h: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  b[24] = 8;
  b[25] = 6;
  return b;
}

describe('image sniffing and validation', () => {
  it('identifies formats from magic bytes, not names or headers', () => {
    expect(sniffImageType(webp)?.mime).toBe('image/webp');
    expect(sniffImageType(pngHeader(800, 400))?.mime).toBe('image/png');
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(sniffImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode('GIF89a......'))).toBeNull();
  });

  it('accepts a real meme asset and reports its dimensions', () => {
    expect(validateImage(webp)).toMatchObject({ ok: true, width: 692, height: 346 });
  });

  it('rejects empty, oversized, tiny, huge, extreme-ratio and disguised files', () => {
    expect(validateImage(new Uint8Array())).toMatchObject({ ok: false, status: 400 });
    expect(validateImage(new Uint8Array(2 * 1024 * 1024 + 1))).toMatchObject({ ok: false, status: 413 });
    expect(validateImage(pngHeader(100, 100))).toMatchObject({ ok: false, status: 422 });
    expect(validateImage(pngHeader(5000, 2000))).toMatchObject({ ok: false, status: 422 });
    expect(validateImage(pngHeader(4000, 500))).toMatchObject({ ok: false, status: 422 });
    expect(validateImage(new TextEncoder().encode('#!/bin/sh\nrm -rf /'))).toMatchObject({ ok: false, status: 415 });
  });

  it('stops reading a stream once it exceeds the limit', async () => {
    const big = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 10; i++) c.enqueue(new Uint8Array(1024));
        c.close();
      },
    });
    expect(await readLimited(big, 4096)).toBeNull();
  });
});

describe('upload endpoint authorization', () => {
  const env = { supabaseUrl: 'https://proj.supabase.co', serviceKey: 'service-key' };
  const req = (headers: Record<string, string> = {}, body: BodyInit = webp) =>
    new Request('https://app.test/api/upload-image', { method: 'POST', headers, body });
  afterEach(() => vi.unstubAllGlobals());

  it('requires a bearer token', async () => {
    expect((await handleUpload(req(), env)).status).toBe(401);
  });

  it('refuses anonymous player sessions', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'u1', is_anonymous: true }))));
    expect((await handleUpload(req({ authorization: 'Bearer t' }), env)).status).toBe(403);
  });

  it('validates bytes before writing, then stores under the host’s folder with the service key', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: '11111111-1111-1111-1111-111111111111', is_anonymous: false }));
        return new Response('{}', { status: 200 });
      }),
    );
    const bad = await handleUpload(req({ authorization: 'Bearer t' }, 'not an image'), env);
    expect(bad.status).toBe(415);
    expect(calls.some((c) => c.url.includes('/storage/'))).toBe(false);

    const ok = await handleUpload(req({ authorization: 'Bearer t', 'content-type': 'image/gif' }), env);
    expect(ok.status).toBe(201);
    const body = (await ok.json()) as { path: string; width: number };
    expect(body.path).toMatch(/^11111111-1111-1111-1111-111111111111\/[0-9a-f-]{36}\.webp$/);
    const put = calls.find((c) => c.url.includes('/storage/v1/object/meme-images/'))!;
    expect((put.init!.headers as Record<string, string>)['content-type']).toBe('image/webp');
    expect((put.init!.headers as Record<string, string>).apikey).toBe('service-key');
    expect((put.init!.headers as Record<string, string>).Authorization).toBeUndefined(); // sb_secret-style key
  });

  it('refuses uploads for games the caller does not host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'host-a', is_anonymous: false }));
        if (url.includes('/rest/v1/games')) return new Response(JSON.stringify([{ host_id: 'host-b', status: 'draft' }]));
        return new Response('{}');
      }),
    );
    const r = new Request('https://app.test/api/upload-image?gameId=22222222-2222-2222-2222-222222222222', {
      method: 'POST',
      headers: { authorization: 'Bearer t' },
      body: webp,
    });
    expect((await handleUpload(r, env)).status).toBe(404);
  });
});
