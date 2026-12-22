import { useEffect, useState } from 'react';
import { Film, RotateCw } from 'lucide-react';
import { api } from '@/lib/api';
import { imageUrl } from '@/lib/images';
import type { ImageRef } from '@/lib/types';
import { cn } from '@/lib/cn';

/**
 * Meme image with a fixed aspect ratio (no layout shift), a loading skeleton,
 * and a branded fallback that never blocks the clues, input or timer.
 */
export function MemeImage({
  image,
  memeFormat,
  gameId,
  className,
  priority,
  fallbackClue,
}: {
  image: ImageRef;
  memeFormat: string;
  gameId?: string;
  className?: string;
  priority?: boolean;
  fallbackClue?: string;
}) {
  const src = imageUrl(image);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error');
  const [attempt, setAttempt] = useState(0);
  const ratio = image.width && image.height ? `${image.width} / ${image.height}` : '2 / 1';

  useEffect(() => {
    setStatus(src ? 'loading' : 'error');
    setAttempt(0);
  }, [src]);

  const retrySrc = src && attempt > 0 ? `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}` : src;

  return (
    <figure
      className={cn('relative w-full overflow-hidden rounded-2xl bg-charcoal ring-1 ring-white/10', className)}
      style={{ aspectRatio: ratio }}
      data-testid="meme-image"
      data-status={status}
    >
      {status === 'loading' && <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-steel/60 via-steel/30 to-steel/60" aria-hidden />}
      {retrySrc && status !== 'error' && (
        <img
          key={retrySrc}
          src={retrySrc}
          alt={image.alt ?? memeFormat}
          className={cn('size-full transition-opacity duration-300', fallbackClue ? 'object-contain' : 'object-cover', status === 'loaded' ? 'opacity-100' : 'opacity-0')}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          {...{ fetchpriority: priority ? 'high' : 'auto' }}
          onLoad={() => setStatus('loaded')}
          onError={() => {
            setStatus('error');
            if (gameId) void api.logClientEvent(gameId, 'image_load_failed', { path: image.path, source: image.source, attempt });
          }}
        />
      )}
      {status === 'error' && (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_30%_20%,rgb(139_108_255/0.25),transparent_55%),radial-gradient(circle_at_80%_90%,rgb(63_216_242/0.18),transparent_50%)] p-4 text-center">
          <div className="grid justify-items-center gap-2">
            {fallbackClue ? <p className="text-sm font-semibold text-ink sm:text-lg">{fallbackClue}</p> : <>
              <Film className="size-10 text-cyan" aria-hidden />
              <p className="display text-2xl font-extrabold sm:text-3xl">{memeFormat}</p>
              <p className="text-sm text-mist">{src ? 'The meme image didn’t load. The clues below are all you need.' : 'This case is clue-only.'}</p>
            </>}
            {src && (
              <button
                type="button"
                onClick={() => {
                  setAttempt((a) => a + 1);
                  setStatus('loading');
                }}
                className="mt-1 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-cyan ring-1 ring-cyan/40 hover:bg-cyan/10"
              >
                <RotateCw className="size-4" aria-hidden /> Retry image
              </button>
            )}
          </div>
        </div>
      )}
      {image.alt && <figcaption className="sr-only">{image.alt}</figcaption>}
    </figure>
  );
}
