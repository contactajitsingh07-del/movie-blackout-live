import { env } from './env';
import type { ImageRef } from './types';

export const STORAGE_BUCKET = 'meme-images';

export function imageUrl(image: Pick<ImageRef, 'source' | 'path'>): string | null {
  if (!image.path) return null;
  if (image.source === 'asset') return image.path;
  if (image.source === 'storage') return `${env.supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${image.path}`;
  return null;
}
