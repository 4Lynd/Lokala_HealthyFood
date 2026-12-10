import { existsSync } from 'node:fs';
import path from 'node:path';
import Image from 'next/image';

export type SiteImageAspect = 'hero' | 'wide' | 'square';
export type SiteImageTone = 'light' | 'dark';

export interface SiteImageProps {
  /** File name inside apps/web/public/images/ (e.g. "hero-box.jpg") */
  filename?: string;
  /** Accessible alternative text (always required) */
  alt: string;
  /** Visible marker label rendered inside placeholder box when the file is not yet available */
  placeholderLabel?: string;
  aspect?: SiteImageAspect;
  tone?: SiteImageTone;
  priority?: boolean;
  sizes?: string;
  className?: string;
}

const ASPECT_CLASSES: Record<SiteImageAspect, string> = {
  hero: 'aspect-[4/5] rounded-hero',
  wide: 'aspect-[16/10] rounded-slot',
  square: 'aspect-square rounded-slot',
};

const TONE_CLASSES: Record<SiteImageTone, string> = {
  light: 'bg-slot text-slot-foreground border border-primary/15',
  dark: 'bg-slot-dark text-slot-dark-foreground border border-background/20',
};

function resolvePublicImageSrc(filename: string | undefined): string | null {
  if (!filename) return null;
  const cleanName = path.basename(filename.trim());
  if (!cleanName || cleanName.startsWith('.')) return null;

  const candidates = [
    path.join(process.cwd(), 'public', 'images', cleanName),
    path.join(process.cwd(), 'apps', 'web', 'public', 'images', cleanName),
  ];

  for (const fullPath of candidates) {
    if (existsSync(fullPath)) {
      return `/images/${cleanName}`;
    }
  }
  return null;
}

export function SiteImage({
  filename,
  alt,
  placeholderLabel,
  aspect = 'wide',
  tone = 'light',
  priority = false,
  sizes = '(max-width: 768px) 100vw, 50vw',
  className = '',
}: SiteImageProps) {
  const resolvedSrc = resolvePublicImageSrc(filename);
  const shapeClass = ASPECT_CLASSES[aspect];

  if (resolvedSrc) {
    return (
      <div className={`relative w-full overflow-hidden ${shapeClass} ${className}`.trim()}>
        <Image
          src={resolvedSrc}
          alt={alt}
          fill
          priority={priority}
          sizes={sizes}
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      data-picture-slot={filename ?? 'placeholder'}
      className={`flex w-full items-center justify-center p-6 text-center text-sm font-medium ${shapeClass} ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      <div className="flex max-w-xs flex-col items-center gap-1.5 rounded-2xl border border-dashed border-current/35 px-5 py-4">
        <span>{placeholderLabel ?? alt}</span>
      </div>
    </div>
  );
}
