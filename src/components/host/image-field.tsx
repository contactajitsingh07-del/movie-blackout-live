import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ImageOff, Library, Upload } from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import manifest from '@/data/meme-manifest.json';
import rebusManifest from '@/data/rebus-manifest.json';
import { supabase } from '@/lib/supabase';
import { describeError } from '@/lib/errors';
import { cn } from '@/lib/cn';
import type { ImageSource } from '@/lib/types';
import { MemeImage } from '@/components/game/meme-image';
import { Button } from '@/components/ui/button';

export type ImageValue = {
  image_source: ImageSource;
  image_path: string | null;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
};

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];

export function ImageField({
  value,
  onChange,
  memeFormat,
  gameId,
  error,
  rebus = false,
}: {
  value: ImageValue;
  onChange: (v: Partial<ImageValue>) => void;
  memeFormat: string;
  gameId?: string;
  error?: string;
  rebus?: boolean;
}) {
  const sourceTab = value.image_source === 'none' ? 'none' : value.image_source === 'storage' ? 'upload' : 'library';
  const [tab, setTab] = useState<string>(sourceTab);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setTab(sourceTab), [sourceTab]);

  async function upload(file: File) {
    // Quick client checks for fast feedback; the server sniffs the real bytes.
    if (!ACCEPT.includes(file.type)) return toast.error('Upload a PNG, JPEG or WebP image.');
    if (file.size > MAX_BYTES) return toast.error('Images must be 2 MB or smaller.');
    setUploading(true);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch(`/api/upload-image${gameId ? `?gameId=${encodeURIComponent(gameId)}` : ''}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const body = (await res.json().catch(() => ({}))) as { path?: string; width?: number; height?: number; error?: string };
      if (!res.ok || !body.path) throw new Error(body.error ?? `Upload failed (${res.status})`);
      onChange({ image_source: 'storage', image_path: body.path, image_width: body.width ?? null, image_height: body.height ?? null });
      toast.success('Image uploaded');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="grid gap-3">
      <MemeImage
        image={{ source: value.image_source, path: value.image_path, alt: value.image_alt, width: value.image_width, height: value.image_height }}
        memeFormat={memeFormat || 'Meme format'}
        fallbackClue={rebus ? value.image_alt ?? 'Choose a puzzle image or use a text clue.' : undefined}
        className="max-w-md"
      />
      {error && <p className="text-sm text-wrong" role="alert">{error}</p>}
      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="flex gap-1 rounded-xl bg-night/60 p-1 ring-1 ring-white/10" aria-label="Image source">
          {[
            { v: 'library', icon: Library, label: 'Library' },
            { v: 'upload', icon: Upload, label: 'Upload' },
            { v: 'none', icon: ImageOff, label: 'No image' },
          ].map((t) => (
            <Tabs.Trigger
              key={t.v}
              value={t.v}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-mist data-[state=active]:bg-white/10 data-[state=active]:text-ink"
            >
              <t.icon className="size-4" aria-hidden /> {t.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="library" className="pt-3">
          <ul className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4" aria-label={rebus ? 'Puzzle image library' : 'Meme library'}>
            {(rebus ? rebusManifest : manifest).map((m) => {
              const selected = value.image_source === 'asset' && value.image_path === m.path;
              return (
                <li key={m.assetId}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Use ${m.assetId}: ${m.alt}`}
                    onClick={() => onChange({ image_source: 'asset', image_path: m.path, image_alt: rebus ? m.alt : value.image_alt || m.alt, image_width: m.width, image_height: m.height })}
                    className={cn('block w-full overflow-hidden rounded-lg ring-2', selected ? 'ring-cyan' : 'ring-transparent hover:ring-white/30')}
                  >
                    <img src={m.path} alt="" loading="lazy" className="aspect-[2/1] w-full object-cover" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Tabs.Content>
        <Tabs.Content value="upload" className="grid gap-2 pt-3">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT.join(',')}
            className="sr-only"
            id="meme-upload"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          <Button type="button" variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" aria-hidden /> {value.image_source === 'storage' ? 'Replace image' : 'Choose an image'}
          </Button>
          <p className="text-sm text-fog">PNG, JPEG or WebP, up to 2 MB, between 200 and 4096 pixels wide. A 2:1 ratio fits best.</p>
        </Tabs.Content>
        <Tabs.Content value="none" className="grid gap-2 pt-3">
          <p className="text-sm text-mist">{rebus ? 'Players will solve the puzzle from the clue text.' : 'Players will see a branded card with the meme format label instead of an image.'}</p>
          <Button type="button" variant="secondary" onClick={() => onChange({ image_source: 'none', image_path: null, image_width: null, image_height: null })} disabled={value.image_source === 'none'}>
            {rebus ? 'Use a text clue' : 'Use the label card'}
          </Button>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
